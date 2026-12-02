import logging
import smtplib
from email.message import EmailMessage

from app.core.config import settings

logger = logging.getLogger("uvicorn.error")


class EmailDeliveryError(Exception):
    pass


def smtp_configured() -> bool:
    return bool(settings.SMTP_HOST.strip() and settings.SMTP_FROM.strip())


def deliver_link(to: str, subject: str, body: str, link: str, log_label: str) -> bool:
    """Send the message when SMTP is configured. Otherwise print the link for local testing."""
    if not smtp_configured():
        logger.info("%s: %s", log_label, link)
        return False

    message = EmailMessage()
    message["From"] = settings.SMTP_FROM
    message["To"] = to
    message["Subject"] = subject
    message.set_content(body)

    try:
        with smtplib.SMTP(settings.SMTP_HOST.strip(), settings.SMTP_PORT, timeout=20) as smtp:
            if settings.SMTP_USE_TLS:
                smtp.starttls()
            username = settings.SMTP_USERNAME.strip()
            # Gmail app passwords are often copied with spaces; SMTP expects none.
            password = settings.SMTP_PASSWORD.replace(" ", "")
            if username:
                smtp.login(username, password)
            smtp.send_message(message)
    except (OSError, smtplib.SMTPException) as exc:
        detail = getattr(exc, "smtp_code", None) or getattr(exc, "errno", None) or ""
        logger.info("Email failed: %s %s", type(exc).__name__, detail)
        raise EmailDeliveryError("Email could not be sent") from exc
    return True
