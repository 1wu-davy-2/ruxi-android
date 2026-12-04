from __future__ import annotations

import logging
import smtplib
from email.message import EmailMessage

from .config import settings

logger = logging.getLogger("ruxi.mail")


def _html_body(code: str) -> str:
    """邮件客户端兼容的内联样式模板：不引用外部资源，不依赖深色模式。"""
    return f"""\
<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>入戏 · 登录验证码</title>
</head>
<body style="margin:0;padding:0;background:#f5f0f3;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">
  你的入戏验证码是 {code}，10 分钟内有效。
</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"
       style="background:#f5f0f3;padding:32px 12px;">
  <tr>
    <td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"
             style="max-width:520px;background:#0b0a0f;border-radius:20px;overflow:hidden;
                    font-family:-apple-system,BlinkMacSystemFont,'Segoe UI','PingFang SC','Microsoft YaHei',sans-serif;">
        <tr>
          <td style="padding:34px 36px 8px;">
            <div style="font-size:13px;letter-spacing:6px;color:#b6acbe;text-transform:uppercase;">
              RUXI
            </div>
            <div style="margin-top:10px;font-size:30px;line-height:1.2;letter-spacing:12px;
                        color:#f1ebf2;font-weight:300;">
              入戏
            </div>
            <div style="margin-top:8px;font-size:13px;line-height:1.7;color:#b6acbe;">
              一步入戏，慢慢来。
            </div>
          </td>
        </tr>
        <tr>
          <td style="padding:22px 36px 0;">
            <div style="height:1px;background:#2a2333;line-height:1px;font-size:0;">&nbsp;</div>
          </td>
        </tr>
        <tr>
          <td style="padding:26px 36px 0;">
            <div style="font-size:15px;color:#f1ebf2;font-weight:500;">登录验证码</div>
            <div style="margin-top:8px;font-size:13px;line-height:1.8;color:#b6acbe;">
              请在 App 的验证码输入框中填写下面这串数字：
            </div>
          </td>
        </tr>
        <tr>
          <td style="padding:20px 36px 0;">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"
                   style="background:#17111e;border:1px dashed #4a3b52;border-radius:14px;">
              <tr>
                <td align="center" style="padding:22px 12px;">
                  <div style="font-family:'SFMono-Regular',Consolas,'Liberation Mono',Menlo,monospace;
                              font-size:34px;line-height:1.1;letter-spacing:10px;color:#e7a3ac;
                              font-weight:600;padding-left:10px;">
                    {code}
                  </div>
                </td>
              </tr>
            </table>
          </td>
        </tr>
        <tr>
          <td style="padding:18px 36px 0;">
            <table role="presentation" cellpadding="0" cellspacing="0" border="0">
              <tr>
                <td style="font-size:12px;color:#e6c283;">
                  10 分钟内有效
                </td>
                <td style="padding-left:14px;font-size:12px;color:#6f6678;">
                  请勿转发给他人
                </td>
              </tr>
            </table>
          </td>
        </tr>
        <tr>
          <td style="padding:26px 36px 0;">
            <div style="font-size:12px;line-height:1.9;color:#6f6678;">
              如果不是你本人操作，忽略这封邮件即可，验证码会自动失效。<br>
              入戏不会通过任何方式向你索要验证码。
            </div>
          </td>
        </tr>
        <tr>
          <td style="padding:30px 36px 34px;">
            <div style="height:1px;background:#2a2333;line-height:1px;font-size:0;">&nbsp;</div>
            <div style="margin-top:16px;font-size:11px;line-height:1.8;color:#5f5669;">
              入戏 · 仅面向年满 18 周岁的用户<br>
              这封邮件由系统自动发送，请勿直接回复
            </div>
          </td>
        </tr>
      </table>
    </td>
  </tr>
</table>
</body>
</html>
"""


def send_code_email(to: str, code: str) -> None:
    if settings.email_mode != "smtp" or not settings.smtp_configured:
        logger.warning("EMAIL_MODE=%s; verification code for %s is %s", settings.email_mode, to, code)
        return

    message = EmailMessage()
    message["Subject"] = "入戏 · 登录验证码"
    message["From"] = settings.smtp_from or settings.smtp_user
    message["To"] = to
    message.set_content(
        f"你的入戏验证码是：{code}\n\n"
        "10 分钟内有效。如果不是你本人操作，请忽略这封邮件。\n"
        "入戏不会通过任何方式向你索要验证码。\n"
    )
    message.add_alternative(_html_body(code), subtype="html")

    with smtplib.SMTP_SSL(settings.smtp_host, settings.smtp_port, timeout=20) as smtp:
        smtp.login(settings.smtp_user, settings.smtp_password)
        smtp.send_message(message)

    logger.info("verification code sent to %s", to)
