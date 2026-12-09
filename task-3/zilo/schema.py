"""
Everything for the Swagger docs page lives here, so views.py stays clean.

Each view only sets a few plain attributes, and this file turns them into docs:
    tag             -> the group name in Swagger ("2. Money")
    serializer_class -> the form the endpoint takes (request body)
    response_class  -> what the endpoint gives back
    filter_examples -> example filter boxes on list endpoints
    the docstring   -> the description under the endpoint
"""

from drf_spectacular.extensions import OpenApiSerializerFieldExtension
from drf_spectacular.openapi import AutoSchema
from drf_spectacular.plumbing import build_basic_type
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import OpenApiParameter


class ZiloAutoSchema(AutoSchema):
    """Reads tag / response_class / filter_examples from the view."""

    def get_tags(self):
        tag = getattr(self.view, "tag", None)
        return [tag] if tag else super().get_tags()

    def docstring_lines(self):
        doc = (type(self.view).__doc__ or "").strip()
        return [line.strip() for line in doc.splitlines()]

    def get_summary(self):
        """First line of the view's docstring = the short title in Swagger."""
        lines = self.docstring_lines()
        return lines[0] if lines and lines[0] else super().get_summary()

    def get_description(self):
        """The rest of the docstring = the longer text when you open it."""
        return " ".join(self.docstring_lines()[1:]).strip()

    def get_request_serializer(self):
        if hasattr(self.view, "response_class") and self.view.serializer_class is None:
            return None  # this endpoint takes no body
        return super().get_request_serializer()

    def get_response_serializers(self):
        response = getattr(self.view, "response_class", None)
        return response if response is not None else super().get_response_serializers()

    def get_override_parameters(self):
        params = super().get_override_parameters()
        if getattr(self.view, "action", None) == "list":
            params = params + list_parameters(getattr(self.view, "filter_examples", []))
        return params


def list_parameters(filter_examples):
    """The dynamic-rest query boxes shown on every list endpoint."""
    params = [
        OpenApiParameter("sort[]", OpenApiTypes.STR, many=True,
                         description="Sort by a field. Put - in front for descending, e.g. -amount"),
        OpenApiParameter("include[]", OpenApiTypes.STR, many=True,
                         description="Add fields or related objects, e.g. customer.*"),
        OpenApiParameter("exclude[]", OpenApiTypes.STR, many=True,
                         description="Remove fields from the result, e.g. details"),
        OpenApiParameter("page", OpenApiTypes.INT),
        OpenApiParameter("per_page", OpenApiTypes.INT, description="Rows per page (max 100)"),
    ]
    for name, description in filter_examples:
        params.append(OpenApiParameter(name, OpenApiTypes.STR, description=description))
    return params


class DynamicRelationFieldExtension(OpenApiSerializerFieldExtension):
    """A DynamicRelationField is shown as the related object's id
    (or the full object when you ask for it with include[])."""

    target_class = "dynamic_rest.fields.DynamicRelationField"

    def map_serializer_field(self, auto_schema, direction):
        return build_basic_type(OpenApiTypes.INT)


def hide_extra_routes(endpoints):
    """Hides from the docs: the API root page, and dynamic-rest's bulk
    PATCH/DELETE on whole lists (we only document one-row edits)."""
    shown = []
    for path, path_regex, method, callback in endpoints:
        if path in ("/api/", "/api/{format}"):
            continue
        if "{" not in path and method in ("PUT", "PATCH", "DELETE"):
            continue
        shown.append((path, path_regex, method, callback))
    # keep the urls.py order of paths, and show each path's buttons as GET, POST, PUT, PATCH, DELETE
    path_order = {}
    for path, *_ in shown:
        path_order.setdefault(path, len(path_order))
    method_order = ["GET", "POST", "PUT", "PATCH", "DELETE"]
    shown.sort(key=lambda e: (path_order[e[0]], method_order.index(e[2])))
    return shown
