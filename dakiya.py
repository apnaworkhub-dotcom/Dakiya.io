"""Server-only Dakiya client for Python 3.10+."""
from json import dumps, loads
from urllib.parse import urlparse
from uuid import uuid4
from http.client import HTTPSConnection, HTTPConnection

class Dakiya:
    def __init__(self, api_key, origin="https://dakiya.io"):
        u = urlparse(origin)
        if (u.scheme != "https" and (u.scheme != "http" or u.hostname != "127.0.0.1")) or not u.hostname or u.username or u.password or u.query or u.fragment or u.path:
            raise ValueError("Expected an HTTPS origin")
        if not api_key:
            raise ValueError("Missing API key")
        self._key, self._origin = api_key, u

    def _call(self, route, data=None, request_id=None):
        conn = (HTTPSConnection if self._origin.scheme == "https" else HTTPConnection)(self._origin.netloc, timeout=15)
        try:
            headers = {"Authorization": "Bearer " + self._key}
            if data is not None:
                headers.update({"Content-Type": "application/json", "Idempotency-Key": request_id or str(uuid4())})
            conn.request("POST" if data is not None else "GET", "/v1/" + route,
                         dumps(data).encode() if data is not None else None, headers)
            response = conn.getresponse()
            if not 200 <= response.status < 300:
                raise RuntimeError("Dakiya API returned %d" % response.status)
            return loads(response.read())
        finally:
            conn.close()

    def send(self, message, request_id=None):
        return self._call("emails", message, request_id)

    def batch(self, messages, request_id=None):
        return self._call("emails/batch", messages, request_id)

    def emails(self):
        return self._call("emails")

    def events(self):
        return self._call("events")
