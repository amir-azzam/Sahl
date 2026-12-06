from django.apps import AppConfig


class ZiloConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "zilo"
    verbose_name = "Zilo-Cash"

    def ready(self):
        from . import schema  # noqa: F401  registers the Swagger extension
