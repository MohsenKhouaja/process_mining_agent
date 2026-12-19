"""Production entrypoint: `uvicorn observe.api.main:app --workers 1`."""
from dotenv import load_dotenv

load_dotenv()

from observe.api.app import create_app  # noqa: E402

app = create_app()
