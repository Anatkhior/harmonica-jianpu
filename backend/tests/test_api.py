from pathlib import Path
from shutil import copyfile

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.omr.errors import OMRConfigurationError
from app.omr.service import OMRTranscriptionResult
from app.omr.validation import OMR_SUFFIXES

FIXTURES = Path(__file__).parent / "fixtures"


def test_health_endpoint():
    client = TestClient(app)

    response = client.get("/api/health")

    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_convert_musicxml_endpoint():
    client = TestClient(app)
    path = FIXTURES / "c_major_scale.musicxml"

    with path.open("rb") as file:
        response = client.post(
            "/api/convert",
            files={"file": ("c_major_scale.musicxml", file, "application/xml")},
        )

    assert response.status_code == 200
    body = response.json()
    assert body["sourceType"] == "musicxml"
    assert "omr" not in body
    assert body["warnings"] == []
    assert [event["symbol"] for event in body["events"][:4]] == ["1", "2", "3", "4"]
    assert body["events"][0]["durationQuarter"] == 1.0
    assert [event["offsetQuarter"] for event in body["events"]] == [0, 1, 2, 3]
    assert [event["measureOffsetQuarter"] for event in body["events"]] == [0, 0, 0, 0]
    assert [event["midiPitch"] for event in body["events"]] == [60, 62, 64, 65]
    assert body["events"][0]["timeSignature"] == "4/4"
    assert body["events"][0]["isRest"] is False
    assert body["events"][0]["harmonica"]["label"] == "1吹"


def test_convert_preserves_compound_beats_and_ties_across_measures():
    score = b"""<score-partwise version="4.0">
      <part-list><score-part id="P1"><part-name>Melody</part-name></score-part></part-list>
      <part id="P1">
        <measure number="1">
          <attributes><divisions>2</divisions><time><beats>6</beats><beat-type>8</beat-type></time></attributes>
          <direction><sound tempo="84"/></direction>
          <note><rest/><duration>3</duration><type>quarter</type><dot/></note>
          <note><pitch><step>D</step><octave>4</octave></pitch><duration>1</duration><type>eighth</type></note>
          <note><pitch><step>C</step><octave>4</octave></pitch><duration>2</duration><tie type="start"/><type>quarter</type></note>
        </measure>
        <measure number="2">
          <note><pitch><step>C</step><octave>4</octave></pitch><duration>6</duration><tie type="stop"/><type>half</type><dot/></note>
        </measure>
        <measure number="3">
          <attributes><time><beats>2</beats><beat-type>4</beat-type></time></attributes>
          <direction><sound tempo="72"/></direction>
          <note><rest measure="yes"/><duration>4</duration></note>
        </measure>
      </part>
    </score-partwise>"""
    client = TestClient(app)

    response = client.post("/api/convert", files={"file": ("rhythm.musicxml", score, "application/xml")})

    assert response.status_code == 200
    events = response.json()["events"]
    assert response.json()["tempoChanges"] == [
        {"offsetQuarter": 0, "bpm": 84},
        {"offsetQuarter": 6, "bpm": 72},
    ]
    assert [event["measureOffsetQuarter"] for event in events] == [0, 0, 0, 3, 6]
    assert [event["timeSignature"] for event in events] == ["6/8", "6/8", "6/8", "6/8", "2/4"]
    assert [event["beat"] for event in events] == pytest.approx([1, 2, 7 / 3, 1, 1])
    assert [event["tieType"] for event in events] == [None, None, "start", "stop", None]
    assert [event["durationQuarter"] for event in events] == [1.5, 0.5, 1, 3, 2]


def test_rejects_unsupported_file_type():
    client = TestClient(app)

    response = client.post(
        "/api/convert",
        files={"file": ("melody.txt", b"hello", "text/plain")},
    )

    assert response.status_code == 400
    assert response.json()["detail"] == "Unsupported file type"


def test_convert_cleans_upload_temp_file_when_write_fails(monkeypatch, tmp_path):
    client = TestClient(app, raise_server_exceptions=False)
    leaked_path = tmp_path / "upload.musicxml"

    class FailingTempFile:
        name = str(leaked_path)

        def __enter__(self):
            leaked_path.touch()
            return self

        def __exit__(self, exc_type, exc, traceback):
            return False

        def write(self, content):
            raise OSError("disk full")

    def fake_named_temporary_file(delete, suffix):
        assert delete is False
        assert suffix == ".musicxml"
        return FailingTempFile()

    monkeypatch.setattr("app.api.routes.NamedTemporaryFile", fake_named_temporary_file)

    response = client.post(
        "/api/convert",
        files={"file": ("melody.musicxml", b"<score-partwise />", "application/xml")},
    )

    assert response.status_code == 500
    assert leaked_path.exists() is False


def test_convert_pdf_uses_omr_then_existing_conversion(monkeypatch):
    client = TestClient(app)
    calls = []
    output_dirs = []

    def fake_transcribe_score_to_musicxml(input_path, suffix, output_dir, settings):
        musicxml_path = output_dir / "c_major_scale.musicxml"
        copyfile(FIXTURES / "c_major_scale.musicxml", musicxml_path)
        calls.append(
            {
                "input_path": input_path,
                "input_exists": input_path.exists(),
                "suffix": suffix,
                "output_dir": output_dir,
                "settings": settings,
            }
        )
        output_dirs.append(output_dir)
        return OMRTranscriptionResult(
            musicxml_path=musicxml_path,
            engine="audiveris",
            message="OMR 识别完成，请人工核对结果。",
        )

    monkeypatch.setattr(
        "app.api.routes.transcribe_score_to_musicxml",
        fake_transcribe_score_to_musicxml,
    )

    response = client.post(
        "/api/convert",
        files={"file": ("melody.pdf", b"%PDF fake", "application/pdf")},
    )

    assert response.status_code == 200
    body = response.json()
    assert body["sourceType"] == "omr"
    assert body["omr"] == {
        "engine": "audiveris",
        "generatedMusicXml": True,
        "message": "OMR 识别完成，请人工核对结果。",
    }
    assert [event["symbol"] for event in body["events"][:4]] == ["1", "2", "3", "4"]
    assert len(calls) == 1
    assert calls[0]["suffix"] == ".pdf"
    assert calls[0]["input_exists"] is True
    assert output_dirs
    assert output_dirs[0].exists() is False


def test_convert_pdf_reports_omr_transcription_configuration_error(monkeypatch):
    client = TestClient(app)
    message = "当前环境未配置 Audiveris，请安装后设置 AUDIVERIS_CMD。"

    def fake_transcribe_score_to_musicxml(input_path, suffix, output_dir, settings):
        raise OMRConfigurationError(message)

    monkeypatch.setattr(
        "app.api.routes.transcribe_score_to_musicxml",
        fake_transcribe_score_to_musicxml,
    )

    response = client.post(
        "/api/convert",
        files={"file": ("melody.jpg", b"fake image", "image/jpeg")},
    )

    assert response.status_code == 503
    assert response.json()["detail"] == message


def test_convert_image_reports_invalid_omr_settings(monkeypatch):
    client = TestClient(app)
    monkeypatch.setenv("OMR_TIMEOUT_SECONDS", "abc")

    response = client.post(
        "/api/convert",
        files={"file": ("melody.jpg", b"fake image", "image/jpeg")},
    )

    assert response.status_code == 503
    assert "OMR 配置无效" in response.json()["detail"]


def test_convert_omr_generated_chord_musicxml_reports_unprocessable(monkeypatch):
    client = TestClient(app)

    def fake_transcribe_score_to_musicxml(input_path, suffix, output_dir, settings):
        musicxml_path = output_dir / "chord_input.musicxml"
        copyfile(FIXTURES / "chord_input.musicxml", musicxml_path)
        return OMRTranscriptionResult(
            musicxml_path=musicxml_path,
            engine="audiveris",
            message="OMR 识别完成，请人工核对结果。",
        )

    monkeypatch.setattr(
        "app.api.routes.transcribe_score_to_musicxml",
        fake_transcribe_score_to_musicxml,
    )

    response = client.post(
        "/api/convert",
        files={"file": ("melody.jpg", b"fake image", "image/jpeg")},
    )

    assert response.status_code == 422
    assert "Only single-line melody MusicXML is supported" in response.json()["detail"]


def test_supported_suffixes_include_omr_suffixes():
    from app.api.routes import SUPPORTED_SUFFIXES

    assert OMR_SUFFIXES <= SUPPORTED_SUFFIXES
