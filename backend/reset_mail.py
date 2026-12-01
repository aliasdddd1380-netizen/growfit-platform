"""Optional SMTP delivery; secrets are provided by the operator, never stored in source."""
import os, smtplib, ssl
from email.message import EmailMessage


def configured():
    return bool(os.environ.get('GROWFIT_SMTP_HOST') and os.environ.get('GROWFIT_SMTP_FROM'))


def send(email, token):
    host=os.environ['GROWFIT_SMTP_HOST']; sender=os.environ['GROWFIT_SMTP_FROM']
    msg=EmailMessage(); msg['From']=sender; msg['To']=email; msg['Subject']='GrowFit password reset'
    msg.set_content('Enter this one-time token on the GrowFit password recovery form within 15 minutes. If you did not request it, ignore this message.\n\n'+token)
    with smtplib.SMTP_SSL(host,int(os.environ.get('GROWFIT_SMTP_PORT','465')),timeout=10,context=ssl.create_default_context()) as smtp:
        if os.environ.get('GROWFIT_SMTP_USER'): smtp.login(os.environ['GROWFIT_SMTP_USER'],os.environ['GROWFIT_SMTP_PASSWORD'])
        smtp.send_message(msg)
