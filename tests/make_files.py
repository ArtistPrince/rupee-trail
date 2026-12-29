"""Makes the sample statements used by the tests. Every name, number and payment in them is invented."""
import io, os, random, datetime as dt
from reportlab.lib.pagesizes import A4, landscape
from reportlab.pdfgen import canvas
from reportlab.pdfbase import pdfmetrics
from reportlab.lib.pdfencrypt import StandardEncryption
import openpyxl, xlwt
from msoffcrypto.format.ooxml import OOXMLFile

OUT = os.path.join(os.path.dirname(__file__), 'files'); os.makedirs(OUT, exist_ok=True)
random.seed(7)
ACC = '0123000100001234'
people = [('SWIGGY', 'swiggy.pay@yesb', 312.0), ('RAKESH YADAV', '9000000011@ybl', 60.0), ('BLINKIT', 'blinkit@hdfcbank', 418.5), ('ZOMATO', 'zomato-order@ptybl', 255.0),
          ('RAPIDO BIKE TAXI', 'rapido.rides@axb', 87.0), ('SHARMA MEDICAL STORE', 'sharmamed@okaxis', 140.0), ('UPPCL', 'uppcl@sbi', 1240.0), ('RAKESH YADAV', '9000000011@ybl', 60.0)]
rows, bal, ref = [], 1200000, 600000001000
start = dt.date(2026, 11, 1)
for i in range(44):
    d = start + dt.timedelta(days=i * 2 // 3)
    ref += 137
    if i == 2: n, a, c = f'NEFT_IN:HDFCN52026110112345/ACME SOFTWARE PVT LTD/SALARY NOV', 4500000, True
    elif i == 20: n, a, c = f'UPI/CR/{ref}/MYNTRA DESIGNS/HDFC/myntra@hdfcbank/REFUND', 89900, True
    elif i == 30: n, a, c = 'ATM WDL PNB ATM LUCKNOW 004211', 200000, False
    else:
        p = people[i % len(people)]; n, a, c = f'UPI/DR/{ref}/{p[0]}/YESB/{p[1]}/UPI PAYMENT', int(p[2] * 100), False
    bal += a if c else -a
    rows.append((d, n, a, c, bal))
def inr(p, lakh=True):
    r, q = divmod(p, 100); s = str(r)
    if len(s) > 3:
        h, t = s[:-3], s[-3:]; parts = []
        while len(h) > 2: parts.insert(0, h[-2:]); h = h[:-2]
        if h: parts.insert(0, h)
        s = ','.join(parts + [t])
    return f'{s}.{q:02d}'
W = pdfmetrics.stringWidth
def wrap(t, width, size, font='Helvetica'):
    out, cur = [], ''
    for ch in t:
        if W(cur + ch, font, size) > width: out.append(cur); cur = ch
        else: cur += ch
    return out + ([cur] if cur else [])

def bank_pdf(name, heads, cells, owner, size=A4, centred=False, password=None, two_line_head=None, fs=7.5):
    """heads: (text, left, right, align). cells(row) gives one text per column."""
    c = canvas.Canvas(os.path.join(OUT, name), pagesize=size, encrypt=StandardEncryption(password, canPrint=1) if password else None)
    H = size[1]; y = 0
    def top(first):
        nonlocal y
        y = H - 40
        if first:
            for l in owner: c.setFont('Helvetica', 9); c.drawString(36, y, l); y -= 13
            y -= 10
        c.setFont('Helvetica-Bold', fs)
        for t, a, b, al in heads:
            for k, part in enumerate(t.split('\n')):
                yy = y - k * (fs + 1.5)
                {'l': lambda: c.drawString(a, yy, part), 'r': lambda: c.drawRightString(b, yy, part), 'c': lambda: c.drawCentredString((a + b) / 2, yy, part)}[al]()
        y -= 12 * max(h[0].count('\n') + 1 for h in heads) + 4; c.setFont('Helvetica', fs)
    top(True)
    for r in rows:
        vals = cells(r); lines = [wrap(v, h[2] - h[1], fs) if v else [''] for v, h in zip(vals, heads)]
        n = max(len(l) for l in lines); hgt = n * (fs + 1.6)
        if y - hgt < 50: c.setFont('Helvetica', 7); c.drawCentredString(size[0] / 2, 24, f'Page {c.getPageNumber()} of 3'); c.showPage(); top(False)
        for l, (t, a, b, al) in zip(lines, heads):
            off = (n - len(l)) / 2 * (fs + 1.6) if centred else 0
            for k, s in enumerate(l):
                yy = y - off - k * (fs + 1.6)
                (c.drawRightString(b, yy, s) if al == 'r' else c.drawCentredString((a + b) / 2, yy, s) if al == 'c' and len(l) == 1 else c.drawString(a, yy, s))
        y -= hgt + 5
    y -= 8; c.drawString(36, y, 'Unless the constituent notifies the bank of any discrepancy, 26/12/2026 this statement is taken as correct.')
    c.save()

owner = ['Punjab National Bank', 'Account Statement For Account: ' + ACC, 'Customer Name: SAMPLE CUSTOMER', 'IFSC Code: PUNB0012300', 'Statement Period : 01/11/2026 to 30/11/2026']
f = lambda d: d.strftime('%d/%m/%Y')
bank_pdf('pnb-withdrawal-deposit.pdf', [('Transaction\nDate', 36, 90, 'c'), ('Cheque\nNumber', 95, 135, 'c'), ('Withdrawal', 140, 200, 'r'), ('Deposit', 205, 265, 'r'), ('Balance', 270, 345, 'r'), ('Narration', 355, 560, 'c')],
         lambda r: [f(r[0]), '', '' if r[3] else inr(r[2]), inr(r[2]) if r[3] else '', inr(r[4]) + ' Cr.', r[1]], owner, centred=True)
bank_pdf('pnb-locked.pdf', [('Date', 36, 90, 'l'), ('Instrument ID', 95, 150, 'l'), ('Amount', 155, 215, 'r'), ('Type', 225, 250, 'l'), ('Balance', 255, 325, 'r'), ('Remarks', 335, 560, 'l')],
         lambda r: [f(r[0]), '', inr(r[2]), 'CR' if r[3] else 'DR', inr(r[4]), r[1]], owner, password='SAMPLE123')
bank_pdf('hdfc-style.pdf', [('Date', 36, 78, 'c'), ('Narration', 84, 300, 'c'), ('Chq./Ref.No.', 306, 380, 'c'), ('Value Dt', 385, 425, 'c'), ('Withdrawal Amt.', 430, 500, 'r'), ('Deposit Amt.', 505, 575, 'r'), ('Closing Balance', 580, 660, 'r')],
         lambda r: [r[0].strftime('%d/%m/%y'), r[1].replace('/', '-'), '0000' + (r[1].split('/')[2] if r[1].startswith('UPI') else '000000000000'), r[0].strftime('%d/%m/%y'), '' if r[3] else inr(r[2]), inr(r[2]) if r[3] else '', inr(r[4])],
         ['HDFC BANK LIMITED', 'Account No : 50100000005678', 'RTGS/NEFT IFSC : HDFC0001234'], size=landscape(A4))
bank_pdf('sbi-style.pdf', [('Txn Date', 36, 85, 'l'), ('Value\nDate', 90, 135, 'l'), ('Description', 140, 290, 'l'), ('Ref No./Cheque\nNo.', 295, 370, 'l'), ('Debit', 375, 435, 'r'), ('Credit', 440, 500, 'r'), ('Balance', 505, 575, 'r')],
         lambda r: [r[0].strftime('%-d %b %Y'), r[0].strftime('%-d %b %Y'), 'BY TRANSFER-' + r[1] if r[3] else 'TO TRANSFER-' + r[1], 'TRANSFER TO 48987', '' if r[3] else inr(r[2]), inr(r[2]) if r[3] else '', inr(r[4])],
         ['State Bank of India', 'Account Number : 00000030000009012', 'IFS Code : SBIN0001234'])

head = ['Txn No.', 'Txn Date', 'Description', 'Branch Name', 'Cheque No.', 'Dr Amount', 'Cr Amount', 'Balance']
def table(put):
    for i, l in enumerate(owner): put(i, 0, l)
    for k, h in enumerate(head): put(7, k, h)
    for i, r in enumerate(reversed(rows)):
        for k, v in enumerate([f'S{90000 + i}', f(r[0]), r[1], 'LUCKNOW', '', '' if r[3] else inr(r[2]), inr(r[2]) if r[3] else '', inr(r[4]) + ' Cr.']): put(8 + i, k, v)
wb = xlwt.Workbook(); s = wb.add_sheet('Statement'); table(lambda r, c, v: s.write(r, c, v)); wb.save(os.path.join(OUT, 'pnb.xls'))
x = openpyxl.Workbook(); w = x.active
w.append(['Account Number', ACC]); w.append(['IFSC', 'PUNB0012300']); w.append([])
w.append(['Date', 'Narration', 'Debit', 'Credit', 'Balance'])
for r in rows: w.append([dt.datetime(r[0].year, r[0].month, r[0].day), r[1], None if r[3] else r[2] / 100, r[2] / 100 if r[3] else None, r[4] / 100])
for row in w.iter_rows(min_row=5, max_col=1):
    row[0].number_format = 'm/d/yy'
buf = io.BytesIO(); x.save(buf); open(os.path.join(OUT, 'real-dates.xlsx'), 'wb').write(buf.getvalue())
o = OOXMLFile(io.BytesIO(buf.getvalue()))
with open(os.path.join(OUT, 'locked.xlsx'), 'wb') as fh: o.encrypt('SAMPLE123', fh)
with open(os.path.join(OUT, 'sbi-text.xls'), 'w') as fh:
    fh.write('Account Number\t: _00000030000009012\nIFS Code\t: SBIN0001234\n\nTxn Date\tValue Date\tDescription\tRef No./Cheque No.\t        Debit\tCredit\tBalance\n')
    for r in rows: fh.write(f"{r[0]:%d %b %Y}\t{r[0]:%d %b %Y}\t{r[1]}\t\t{'' if r[3] else inr(r[2])}\t{inr(r[2]) if r[3] else ''}\t{inr(r[4])}\n")

# Lists from the three UPI apps, using the same payments so that they can be checked against the bank's
upi = [r for r in rows if r[1].startswith('UPI')]
def app_pdf(name, top, block, step):
    c = canvas.Canvas(os.path.join(OUT, name), pagesize=A4); y = 800
    for l in top: c.setFont('Helvetica', 10); c.drawString(40, y, l); y -= 16
    for i, r in enumerate(upi):
        if y < 90: c.showPage(); y = 800
        for (xx, dy, t, al) in block(r, f'{9 + i % 12:02d}:{(i * 7) % 60:02d}', i): c.setFont('Helvetica', 9); (c.drawRightString if al else c.drawString)(xx, y - dy, t)
        y -= step
    c.save()
def who(r): return r[1].split('/')[3].title()
def rf(r): return r[1].split('/')[2]
def ampm(t): h, m = map(int, t.split(':')); return f"{(h - 1) % 12 + 1:02d}:{m:02d} {'PM' if h >= 12 else 'AM'}"
app_pdf('phonepe.pdf', ['Transaction Statement for +910000000000', '01 Nov, 2026 - 30 Nov, 2026', 'PhonePe', 'Date            Transaction Details                    Type            Amount'],
        lambda r, t, i: [(40, 0, r[0].strftime('%b %d, %Y'), 0), (150, 0, ('Received from ' if r[3] else 'Paid to ') + who(r), 0), (400, 0, 'CREDIT' if r[3] else 'DEBIT', 0), (540, 0, 'Rs.' + inr(r[2]), 1), (40, 12, ampm(t).lower(), 0), (150, 12, f'Transaction ID T26110{i:017d}', 0), (150, 24, 'UTR No. ' + rf(r), 0), (150, 36, ('Credited to ' if r[3] else 'Paid by ') + 'XXXXXX1234', 0)], 56)
app_pdf('gpay.pdf', ['Google Pay', 'Transaction statement', 'Transaction statement period 01 November 2026 - 30 November 2026', 'Date & time          Transaction details                    Amount'],
        lambda r, t, i: [(40, 0, r[0].strftime('%d %b, %Y'), 0), (150, 0, ('Received from ' if r[3] else 'Paid to ') + who(r), 0), (540, 0, 'Rs.' + inr(r[2]), 1), (40, 12, ampm(t), 0), (150, 12, 'UPI Transaction ID: ' + rf(r), 0), (150, 24, ('Paid to' if r[3] else 'Paid by') + ' Punjab National Bank 1234', 0)], 44)
app_pdf('paytm.pdf', ['Paytm', "Paytm Statement for  01 NOV'26 - 30 NOV'26", 'Date & Time      Transaction Details         Notes & Tags     Your Account        Amount'],
        lambda r, t, i: [(40, 0, r[0].strftime('%d %b'), 0), (120, 0, ('Received from ' if r[3] else 'Paid to ') + who(r), 0), (400, 0, 'Punjab National Bank - 34', 0), (550, 0, ('+ ' if r[3] else '- ') + 'Rs.' + inr(r[2]), 1), (40, 12, ampm(t), 0), (120, 12, 'UPI ID: ' + r[1].split('/')[5], 0), (120, 24, 'UPI Ref No: ' + rf(r), 0)], 44)
p = openpyxl.Workbook(); w = p.active; w.title = 'Summary'; w.append(['Paytm UPI Statement'])
w = p.create_sheet('Passbook Payment History'); w.append(['Date', 'Time', 'Transaction Details', 'Other Transaction Details (UPI ID or A/c No)', 'Your Account', 'Amount', 'UPI Ref No.', 'Order ID', 'Remarks', 'Tags', 'Comment'])
for i, r in enumerate(upi): w.append([f(r[0]), f'{9 + i % 12:02d}:{(i * 7) % 60:02d}:11', ('Received from ' if r[3] else 'Paid to ') + who(r), r[1].split('/')[5], 'Punjab National Bank - 34', ('+' if r[3] else '-') + inr(r[2]), rf(r), '', '', '', ''])
p.save(os.path.join(OUT, 'paytm.xlsx'))
c = canvas.Canvas(os.path.join(OUT, 'scan.pdf'), pagesize=A4); c.rect(50, 50, 400, 600, fill=1); c.save()
import json; json.dump([[str(r[0]), r[2], 'in' if r[3] else 'out', r[4], (r[1].split('/')[2] if r[1].startswith('UPI') else None)] for r in rows], open(os.path.join(OUT, 'truth.json'), 'w'))
print(len(rows), 'rows,', len(upi), 'UPI')
