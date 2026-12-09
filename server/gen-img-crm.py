# Genera assets/img-data-crm.js: miniaturas (data URI) de las fotos de frente del CRM (assets/products/crm/*_front.webp).
# Solo se usa en PRUEBA LOCAL (index.html abierto con doble clic): ahí el exhibidor 3D no puede leer fotos sueltas del disco.
# Online no se carga. Volver a correrlo cuando cambien o se agreguen fotos:  python server/gen-img-crm.py
import base64, glob, io, os
from PIL import Image
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
out = []
for f in sorted(glob.glob(os.path.join(root, 'assets', 'products', 'crm', '*_front.webp'))):
    im = Image.open(f).convert('RGBA')
    w = 480
    if im.width > w: im = im.resize((w, round(im.height * w / im.width)), Image.LANCZOS)
    b = io.BytesIO(); im.save(b, 'WEBP', quality=80, method=6)
    key = 'assets/products/crm/' + os.path.basename(f)
    out.append('"%s":"data:image/webp;base64,%s"' % (key, base64.b64encode(b.getvalue()).decode()))
js = '/* GENERADO por server/gen-img-crm.py — no editar a mano. Solo para prueba local (file://). */\n(function(){var I=window.ZALUVO_IMG=window.ZALUVO_IMG||{},D={' + ',\n'.join(out) + '};for(var k in D)I[k]=D[k];})();\n'
open(os.path.join(root, 'assets', 'img-data-crm.js'), 'w', newline='\n').write(js)
print(len(out), 'fotos ·', round(len(js) / 1024), 'KB')
