"""Send emails over SMTP, or write them to a local outbox when SMTP is not configured."""

import logging
import smtplib
import ssl
import time
from email.message import EmailMessage

from api import settings

logger = logging.getLogger("uvicorn.error")


def delivery_mode() -> str:
    return "smtp" if settings.SMTP_HOST else "outbox"


def send_email(to: str, subject: str, text: str, html: str | None = None) -> str:
    """Send one email and return how it was delivered ("smtp" or "outbox")."""
    message = EmailMessage()
    message["From"] = settings.SMTP_FROM
    message["To"] = to
    message["Subject"] = subject
    message.set_content(text)
    if html:
        message.add_alternative(html, subtype="html")

    if settings.SMTP_HOST:
        context = ssl.create_default_context()
        if settings.SMTP_PORT == 465:
            server = smtplib.SMTP_SSL(settings.SMTP_HOST, settings.SMTP_PORT, context=context, timeout=20)
        else:
            server = smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT, timeout=20)
            server.starttls(context=context)
        with server:
            if settings.SMTP_USER:
                server.login(settings.SMTP_USER, settings.SMTP_PASSWORD)
            server.send_message(message)
        return "smtp"

    outbox = settings.AUTH_DIR / "outbox"
    outbox.mkdir(parents=True, exist_ok=True)
    path = outbox / f"{time.strftime('%Y%m%d-%H%M%S')}-{to.replace('@', '_at_')}.eml"
    path.write_bytes(bytes(message))
    logger.warning("SMTP not configured: email to %s written to %s", to, path)
    return "outbox"
