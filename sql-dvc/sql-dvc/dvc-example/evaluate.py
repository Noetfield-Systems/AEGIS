import hashlib,pathlib,sys
a,b,c=map(pathlib.Path,sys.argv[1:])
b.write_text(hashlib.sha256(a.read_bytes()).hexdigest()+'\n')
with c.open('a') as f:f.write(a.name+'\n')
