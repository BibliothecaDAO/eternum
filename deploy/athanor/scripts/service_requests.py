"""One HTTPS, non-redirecting boundary for reading the environment's services."""
import io
import json
import re
from urllib.error import HTTPError
from urllib.parse import urlparse
from urllib.request import HTTPRedirectHandler, Request, build_opener


class RefuseRedirects(HTTPRedirectHandler):
    def redirect_request(self, request, response, code, message, headers, new_url):
        return None


def require_service_url(url):
    parsed = urlparse(url)
    if (parsed.scheme != "https" or not parsed.hostname or parsed.username or parsed.password
            or parsed.query or parsed.fragment):
        raise ValueError("Identity service endpoint must use HTTPS without credentials, query or fragment")
    return url


def identity_service_base(guardian_url):
    require_service_url(guardian_url)
    if not urlparse(guardian_url).path.endswith("/guardian"):
        raise ValueError("guardian_url must be an identity API's /guardian route")
    return guardian_url.removesuffix("/guardian")


def service_json(url, timeout=30):
    require_service_url(url)
    request = Request(url, headers={"Content-Type": "application/json", "User-Agent": "realms-shard-init"})
    try:
        with build_opener(RefuseRedirects()).open(request, timeout=timeout) as response:
            return json.load(response)
    except HTTPError as error:
        body = error.read()
        try:
            code = json.loads(body).get("error", "invalid_service_error")
        except (ValueError, AttributeError):
            code = "invalid_service_error"
        if not isinstance(code, str) or not re.fullmatch(r"[a-z][a-z0-9_]{0,79}", code):
            code = "invalid_service_error"
        error.service_code = code
        error.fp = io.BytesIO(body)
        raise
