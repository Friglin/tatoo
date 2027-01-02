"""Le due reti dei volti, nel formato di js/nn.js.
- YuNet (MIT, Shiqi Yu): dove sono i volti. Sta in js/face-net.js, e' piccola.
- MediaPipe Face Mesh V2 (Apache 2.0, Google): 478 punti del volto. Va in vendor/face-model.wasm (il nome serve solo per poterlo caricare su claude.ai).
Uso: pip install onnx && python3 tools/build_face.py mesh face_landmarks.onnx    oppure    yunet face_detection_yunet_2023mar.onnx
Pesi interi (8 bit per YuNet, 16 per i punti: con 8 si spostano di 2 pixel su 256) con una scala per canale d'uscita; il resto in virgola mobile a 32 bit."""
import base64, json, sys
import numpy as np, onnx
from onnx import numpy_helper as nh, helper

def pack(path, outs, bits):
    g = onnx.load(path).graph; W = {t.name: nh.to_array(t) for t in g.initializer}
    for n in g.node:
        if n.op_type == 'Constant': W[n.output[0]] = nh.to_array(n.attribute[0].t)
    at, ops, blob = {g.input[0].name: 0}, [], bytearray()
    def put(a, t):
        while len(blob) % 4: blob.append(0)
        o = len(blob); blob.extend(a.astype(t).tobytes()); return o
    for n in g.node:
        A = {a.name: helper.get_attribute_value(a) for a in n.attribute}; i = [at[x] for x in n.input if x in at]
        if n.op_type == 'Conv':
            w, b = W[n.input[1]].astype('f4'), W[n.input[2]].astype('f4'); s = np.abs(w).reshape(len(w), -1).max(1) / (2 ** (bits - 1) - 1); s[s == 0] = 1; p = A.get('pads', [0] * 4)
            op = ['conv', i, [A.get('group', 1) * w.shape[1], w.shape[0], w.shape[2], A.get('strides', [1, 1])[0], A.get('group', 1), *p], put(s, '<f4'), put(b, '<f4'), put(np.round(w / s[:, None, None, None]), f'<i{bits // 8}')]
        elif n.op_type == 'PRelu': op = ['prelu', i, put(W[n.input[1]].reshape(-1), '<f4')]
        elif n.op_type == 'Relu': op = ['relu', i]
        elif n.op_type == 'MaxPool': op = ['max', i]
        elif n.op_type == 'Add': op = ['add', i]
        elif n.op_type == 'Resize': op = ['up', i]
        elif n.op_type == 'Pad': op = ['pad', i, int(W[n.input[1]][5])]
        else: # trasposizioni e forme finali: si leggono direttamente i canali
            if i: at[n.output[0]] = i[0]
            continue
        ops.append(op); at[n.output[0]] = len(ops)
    return {'bits': bits, 'ops': ops, 'out': [at[o] for o in outs]}, bytes(blob)

kind, path = sys.argv[1:3]
if kind == 'yunet':
    j, b = pack(path, [f'{k}_{z}' for k in ('cls', 'obj', 'bbox', 'kps') for z in (8, 16, 32)], 8)
    open('js/face-net.js', 'w').write('// YuNet, il rilevatore di volti usato da face.js. MIT License, Copyright (c) 2020 Shiqi Yu <shiqi.yu@gmail.com>. Fatto da tools/build_face.py: la fila delle operazioni e i pesi in base64.\n'
        + 'export const NET = ' + json.dumps(j, separators=(',', ':')) + ';\nexport const W = \'' + base64.b64encode(b).decode() + '\';\n')
else:
    j, b = pack(path, ['Identity', 'Identity_1'], 16); h = json.dumps(j, separators=(',', ':')).encode(); h += b' ' * (-len(h) % 4)
    b = len(h).to_bytes(4, 'little') + h + b; open('vendor/face-model.wasm', 'wb').write(b)
print(kind, len(j['ops']), 'operazioni,', len(b), 'byte')
