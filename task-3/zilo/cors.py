"""
Development-only CORS, so the custom admin panel (trial-website/admin, served on
another port) can call this API from the browser.

The panel sends "Authorization: Token <key>" (no cookies), so allowing any origin
is safe here. Only added to MIDDLEWARE when DEBUG is on (see settings.py).
"""

ALLOWED_HEADERS = "Authorization, Content-Type"
ALLOWED_METHODS = "GET, POST, PUT, PATCH, DELETE, OPTIONS"


class DevCorsMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        is_api = request.path.startswith("/api/")
        if is_api and request.method == "OPTIONS" and "HTTP_ORIGIN" in request.META:
            from django.http import HttpResponse
            response = HttpResponse(status=204)  # browser "preflight" check
        else:
            response = self.get_response(request)
        if is_api:
            response["Access-Control-Allow-Origin"] = "*"
            response["Access-Control-Allow-Headers"] = ALLOWED_HEADERS
            response["Access-Control-Allow-Methods"] = ALLOWED_METHODS
        return response
