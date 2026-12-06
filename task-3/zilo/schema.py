"""
Small helpers so drf-spectacular (Swagger) understands dynamic-rest.
"""

from drf_spectacular.extensions import OpenApiSerializerFieldExtension
from drf_spectacular.plumbing import build_basic_type
from drf_spectacular.types import OpenApiTypes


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
    return shown
