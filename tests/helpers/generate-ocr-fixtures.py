"""Generate invented local OCR/password fixtures. Requires Pillow/reportlab/pypdf."""
from pathlib import Path
from io import BytesIO
from PIL import Image, ImageDraw, ImageFont
from reportlab.pdfgen import canvas
from reportlab.lib.utils import ImageReader
from pypdf import PdfReader, PdfWriter
out=Path(__file__).resolve().parents[1]/'fixtures'
out.mkdir(exist_ok=True)
font_path=Path('/System/Library/Fonts/Helvetica.ttc')
if not font_path.exists(): font_path=Path('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf')
image=Image.new('RGB',(1654,2339),'white');draw=ImageDraw.Draw(image)
font=ImageFont.truetype(str(font_path),48)
for i,line in enumerate(['SYNTHETIC OCR STATEMENT','Statement date 30 November 2026','Closing balance £123.45','Minimum payment £12.34','Credit limit £500.00','Payment due date 15 December 2026','Invented test figures only']):
 draw.text((100,140+i*130),line,font=font,fill='black')
scan=BytesIO();c=canvas.Canvas(scan,pagesize=(595,842));c.drawImage(ImageReader(image),0,0,width=595,height=842);c.showPage();c.save()
(out/'scanned-statement.pdf').write_bytes(scan.getvalue())
for count,name in [(10,'ocr-ten-pages.pdf'),(11,'ocr-eleven-pages.pdf')]:
 limit=PdfWriter();page=PdfReader(BytesIO(scan.getvalue())).pages[0]
 for _ in range(count): limit.add_page(page)
 limit.write(out/name)
text=BytesIO();c=canvas.Canvas(text,pagesize=(595,842));c.drawString(50,780,'Synthetic text page before scanned page');c.showPage();c.save()
(out/'readable-statement.pdf').write_bytes(text.getvalue())
mix=PdfWriter();mix.append(PdfReader(BytesIO(text.getvalue())));mix.append(PdfReader(BytesIO(scan.getvalue())));mix.write(out/'mixed-statement.pdf')
for name,data in [('protected-text.pdf',text.getvalue()),('protected-scan.pdf',scan.getvalue())]:
 w=PdfWriter();w.append(PdfReader(BytesIO(data)));w.encrypt('Synthetic-PDF-Unlock-2026!',algorithm='AES-256');w.write(out/name)
