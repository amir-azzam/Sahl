"""
Django settings for Sahl (the Django project is zilo_cash).

Values that change between computers (secret key, database login) are read
from environment variables. The defaults work for local development.
"""

import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent

# Development only. Set DJANGO_SECRET_KEY to a long random string in production.
SECRET_KEY = os.environ.get(
    "DJANGO_SECRET_KEY",
    "dev-only-insecure-key-change-me-zilo-cash-task-3",
)
DEBUG = os.environ.get("DJANGO_DEBUG", "1") == "1"
ALLOWED_HOSTS = ["localhost", "127.0.0.1"]
if DEBUG:
    # Development only: lets the iPhone app reach the API on this PC's Wi-Fi address
    # (run the server with: python manage.py runserver 0.0.0.0:8000).
    ALLOWED_HOSTS.append("*")

INSTALLED_APPS = [
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    "rest_framework",
    "rest_framework.authtoken",
    "dynamic_rest",
    "drf_spectacular",
    "zilo",
]

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]
if DEBUG:
    # Development only: lets the custom admin panel (trial-website/admin) call the API
    MIDDLEWARE.insert(0, "zilo.cors.DevCorsMiddleware")

ROOT_URLCONF = "zilo_cash.urls"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.debug",
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ],
        },
    },
]

WSGI_APPLICATION = "zilo_cash.wsgi.application"

# PostgreSQL over TCP with a password, so DBeaver (flatpak) can use the same login.
# Development defaults: database zilo_cash, user zilo, password zilo.
# Override with the DB_NAME / DB_USER / DB_PASSWORD / DB_HOST / DB_PORT env variables.
DATABASES = {
    "default": {
        "ENGINE": "django.db.backends.postgresql",
        "NAME": os.environ.get("DB_NAME", "zilo_cash"),
        "USER": os.environ.get("DB_USER", "zilo"),
        "PASSWORD": os.environ.get("DB_PASSWORD", "zilo"),
        "HOST": os.environ.get("DB_HOST", "localhost"),
        "PORT": os.environ.get("DB_PORT", "5432"),
    }
}

AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"},
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator"},
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"},
]

LANGUAGE_CODE = "en-us"
TIME_ZONE = "Africa/Cairo"
USE_I18N = True
USE_TZ = True

STATIC_URL = "static/"

# ID photos. Never inside STATIC or MEDIA: only kyc_api.py can send them.
PRIVATE_KYC_ROOT = os.environ.get("PRIVATE_KYC_ROOT", str(BASE_DIR / "private_kyc"))

# The pretend bank, ATM and phone. Public endpoints here create money, so they are off unless
# somebody asks for them by name. DEBUG must not turn it on.
SIMULATORS_ENABLED = os.environ.get("SIMULATORS_ENABLED", "0") == "1"
DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

# ---------- Django REST Framework ----------
REST_FRAMEWORK = {
    # Customers send "Authorization: Token <key>".
    # Session login is kept so an admin logged in at /admin/ can use the browsable API.
    "DEFAULT_AUTHENTICATION_CLASSES": [
        "rest_framework.authentication.TokenAuthentication",
        "rest_framework.authentication.SessionAuthentication",
    ],
    "DEFAULT_PERMISSION_CLASSES": [
        "rest_framework.permissions.IsAuthenticated",
    ],
    "DEFAULT_SCHEMA_CLASS": "zilo.schema.ZiloAutoSchema",
    # Without this the throttles trust X-Forwarded-For, and each invented address gets a new
    # limit. A server behind a real proxy must set the number of its proxies.
    "NUM_PROXIES": 0,
}

# ---------- dynamic-rest ----------
DYNAMIC_REST = {
    "ENABLE_LINKS": False,  # don't add a "links" block to every object
    "PAGE_SIZE": 20,  # rows per page unless ?per_page= is given
    "MAX_PAGE_SIZE": 100,
}

# ---------- API docs (Swagger / ReDoc) ----------
SPECTACULAR_SETTINGS = {
    "TITLE": "Sahl API",
    "DESCRIPTION": (
        "Mobile wallet API. Log in with POST /api/login/, copy the token, click "
        "**Authorize** and type `Token <your token>`.\n\n"
        "List endpoints support dynamic-rest query parameters: "
        "`filter{field}=value`, `filter{field.gte}=value`, `filter{-field}=value` "
        "(exclude), `sort[]=field` / `sort[]=-field`, `include[]=relation.*`, "
        "`exclude[]=field`, `page`, `per_page`."
    ),
    "VERSION": "1.0.0",
    "SERVE_INCLUDE_SCHEMA": False,
    "PREPROCESSING_HOOKS": ["zilo.schema.hide_extra_routes"],
    "SWAGGER_UI_SETTINGS": {"persistAuthorization": True},
    # keep the order from urls.py (not A-Z), so Swagger follows the menu order
    "SORT_OPERATIONS": False,
    # several fields are called "kind" or "status": give each set of choices its own name
    "ENUM_NAME_OVERRIDES": {
        "TransactionKindEnum": "zilo.models.Transaction.KIND_CHOICES",
        "InstitutionKindEnum": "zilo.models.Institution.KIND_CHOICES",
        "CardStatusEnum": "zilo.models.VirtualCard.STATUS_CHOICES",
        "KycSubmissionStatusEnum": "zilo.models.KycSubmission.STATUS_CHOICES",
        "DepositStatusEnum": "zilo.models.DepositRequest.STATUS_CHOICES",
    },
}
