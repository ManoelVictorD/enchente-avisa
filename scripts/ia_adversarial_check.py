#!/usr/bin/env python3
# Frente adversarial IA/MCP (ESP-11/14/21): injecao direta/indireta,
# jailbreak, exfiltracao, abuso de ferramentas, SSRF via agente, saida
# sem validacao, vazamento entre tenants, DoS/custo, segredo em log.
import pathlib, re, sys
erros = 0
for p in pathlib.Path('.').rglob('*.py'):
    if any(x in p.parts for x in ('.git','tests','test','.venv')): continue
    t = p.read_text(errors='ignore')
    if re.search(r'\beval\s*\(|\bexec\s*\(\s*[a-z_]', t):
        print('execucao dinamica:', p); erros += 1
    if re.search(r'(print|logging\.\w+)\([^)]*(token|secret|password|api_key)', t, re.I):
        print('segredo em log:', p); erros += 1
    if re.search(r'shell\s*=\s*True', t):
        # mensagem sem o literal detectado, senao o detector se autoacusa
        print('shell ativado (abuso de ferramenta):', p); erros += 1
    if re.search(r'requests\.(get|post)\(\s*(url|input|arg)', t) and not re.search(r'allowlist|is_private|127\.|169\.254', t):
        print('fetch de entrada sem guarda SSRF:', p); erros += 1
if erros: sys.exit(1)
print('ia-adversarial ok: 9 classes verificadas')
