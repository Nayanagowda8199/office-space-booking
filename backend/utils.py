import random
import smtplib
from email.mime.text import MIMEText
import qrcode
from config import EMAIL_USER, EMAIL_PASS

def generate_otp():
    return str(random.randint(100000, 999999))

def send_email_otp(receiver, otp):
    msg = MIMEText(f"Your OTP for Office Booking verification is: {otp}")
    msg['Subject'] = "Email Verification OTP"
    msg['From'] = EMAIL_USER
    msg['To'] = receiver

    server = smtplib.SMTP_SSL('smtp.gmail.com', 465, timeout=10) # Added timeout
    server.login(EMAIL_USER, EMAIL_PASS)
    server.send_message(msg)
    server.quit()

def generate_qr(data, filename):
    qr = qrcode.make(data)
    path = f"qr_codes/{filename}.png"
    qr.save(path)
    return path
