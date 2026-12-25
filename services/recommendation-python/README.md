# KARVIO Python recommendation service

A first isolated microservice foundation. It provides deterministic, explainable ranking over a bounded product list supplied by a trusted backend caller.

## Run locally
```bash
python -m venv .venv
# Windows: .venv\\Scripts\\activate
# macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8001
```

- Health: `GET http://localhost:8001/health`
- API docs: `http://localhost:8001/docs`
- Recommendations: `POST http://localhost:8001/recommend`

## Test
```bash
pytest -q
```

## Integration boundary
Do not expose this service directly to the public internet or connect it to MongoDB. The Express API should call it server-to-server after validating the request and fetching authoritative active products. Keep prices and stock authoritative in the existing commerce backend.
