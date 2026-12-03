from __future__ import annotations

import logging
import smtplib
from email.message import EmailMessage

from .config import settings

logger = logging.getLogger("ruxi.mail")


def send_code_email(to: str, code: str) -> None:
    if settings.email_mode != "smtp" or not settings.smtp_configured:
        logger.warning("EMAIL_MODE=%s; verification code for %s is %s", settings.email_mode, to, code)
        return

    message = EmailMessage()
    message["Subject"] = "入戏 · 登录验证码"
    message["From"] = settings.smtp_from or settings.smtp_user
    message["To"] = to
    message.set_content(
        f"你的验证码是：{code}\n\n10 分钟内有效。如果不是你本人操作，请忽略这封邮件。\n"
    )

    with smtplib.SMTP_SSL(settings.smtp_host, settings.smtp_port, timeout=20) as smtp:
        smtp.login(settings.smtp_user, settings.smtp_password)
        smtp.send_message(message)

    logger.info("verification code sent to %s", to)
