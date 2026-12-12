"""Catalogue pictures: the shop owner's Gemini images (E:/scaler/image, one per design template, front and back view)
-> public/catalogue/designs/<CODE>.webp (1200x900, detail page) and <CODE>-sm.webp (600x450, cards).
Run again after adding or replacing an image. The pictures are AI-made; the app says so under each one."""
import os, re, sys
from PIL import Image

SRC = sys.argv[1] if len(sys.argv) > 1 else 'E:/scaler/image'
OUT = os.path.join(os.path.dirname(__file__), '..', 'public', 'catalogue', 'designs')
TEMPLATES = os.path.join(os.path.dirname(__file__), '..', 'src', 'lib', 'designTemplates.ts')

def key(name):  # "Gathered waist Frock" == "Gathered-waist frock"
    return re.sub(r'[^a-z0-9]', '', name.lower())

codes = {key(en): code for code, en in re.findall(r"code: '([A-Z]{2}-\d\d)'.*?name: \['([^']+)'", open(TEMPLATES, encoding='utf-8').read(), re.S)}
os.makedirs(OUT, exist_ok=True)
done, total = [], 0
for f in sorted(os.listdir(SRC)):
    stem, ext = os.path.splitext(f)
    if ext.lower() not in ('.png', '.jpg', '.jpeg', '.webp'):
        continue
    code = codes.get(key(stem))
    if not code:
        print('no template for', f); continue
    im = Image.open(os.path.join(SRC, f)).convert('RGB')
    for suffix, size, q in (('', (1200, 900), 74), ('-sm', (600, 450), 70)):
        out = os.path.join(OUT, code + suffix + '.webp')
        im.resize(size, Image.LANCZOS).save(out, 'WEBP', quality=q, method=6)
        total += os.path.getsize(out)
    done.append(code)
missing = sorted(set(codes.values()) - set(done))
print(len(done), 'designs,', total // 1024, 'KB in all; without a picture:', missing or 'none')
