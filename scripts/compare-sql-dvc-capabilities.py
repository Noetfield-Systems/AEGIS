"""Compare a plain SQLite/CSV evidence workflow and DVC dependency replay.
Native tool operations and authored application rules are explicitly separated.
"""
import csv,hashlib,json,pathlib,sqlite3,subprocess,sys,tempfile
from datetime import date
P=pathlib.Path
source,comparison,out=map(P,sys.argv[1:])
cases=json.loads(source.read_bytes());ref=json.loads(comparison.read_bytes())
assert len(cases['cases'])==26 and cases['sourceReceiptHash']==ref['sourceReceiptHash']=='sha256:3b5948a6a047e81bee4ca670daffc150cc1ff714748ac64fbacacef728e891e7'
out.mkdir(parents=True,exist_ok=False)
keys=['modelHash','datasetHash','evaluationInputHash','actualOutputHash']
def canonical(v):return json.dumps(v,sort_keys=True,separators=(',',':'))
def date_valid(v):
    try:return int(date.fromisoformat(v).isoformat()==v)
    except (ValueError,TypeError):return 0
def identity_valid(v):
    try:
        x=json.loads(v)
        return int(isinstance(x,dict) and set(x)==set(keys) and all(isinstance(h,str) and len(h)==71 and h.startswith('sha256:') and all(c in '0123456789abcdef' for c in h[7:]) for h in x.values()))
    except (ValueError,TypeError):return 0
db=sqlite3.connect(out/'reference.sqlite')
db.create_function('valid_date',1,date_valid);db.create_function('valid_identity',1,identity_valid)
db.execute('CREATE TABLE evidence (event TEXT PRIMARY KEY, origin TEXT, expected INTEGER, asof TEXT, reviewer INTEGER, present INTEGER, status TEXT, expiry TEXT, fixture TEXT, current_fixture TEXT, claimed_identity TEXT, current_identity TEXT)')
for c in cases['cases']:
    e=c['evidence'] or {}
    db.execute('INSERT INTO evidence VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',(c['event'],c['origin'],int(c['expectedFresh']),c['asOf'],int(c['reviewerAuthorized'] is True),int(c['evidence'] is not None),e.get('status'),e.get('validUntil'),e.get('fixtureHash'),c['expectedFixtureHash'],canonical(e.get('externalIdentity')),canonical(c['currentIdentity'])))
db.commit()
sql="""WITH conventional AS (SELECT *, CASE WHEN present=1 AND reviewer=1 AND status='VALID' AND fixture=current_fixture AND valid_date(expiry)=1 AND expiry>=asof THEN 1 ELSE 0 END AS basic FROM evidence)
SELECT event,origin,expected,present AS stored_only,basic,CASE WHEN basic=1 AND valid_identity(claimed_identity)=1 AND valid_identity(current_identity)=1 AND claimed_identity=current_identity THEN 1 ELSE 0 END AS bound FROM conventional ORDER BY rowid"""
# CTE rowid is not a stable exposed column; input event order is restored explicitly below.
sql=sql.replace(' ORDER BY rowid','')
(out/'reference.sql').write_text(sql+'\n')
cur=db.execute(sql);fields=[x[0] for x in cur.description];by={x[0]:dict(zip(fields,x)) for x in cur.fetchall()};rows=[by[c['event']] for c in cases['cases']]
for row,r in zip(rows,ref['rows']):
    assert row['event']==r['event'] and bool(row['basic'])==r['conventional'] and bool(row['bound'])==r['dependencyAware']
with (out/'reference.csv').open('w',newline='') as f:
    w=csv.DictWriter(f,fieldnames=fields);w.writeheader();w.writerows(rows)
db.close()
# DVC actual pipeline dependency experiment, on two policy branches; custom evaluation
# only hashes input bytes. DVC determines whether dependency changes trigger execution.
work=out/'dvc-example';work.mkdir();work=work.resolve()
def run(args):
    p=subprocess.run(args,cwd=work,text=True,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,check=False)
    if p.returncode:
        print(p.stdout,flush=True);p.check_returncode()
    return {'argv':args,'output':p.stdout}
commands=[run(['dvc','--version']),run(['dvc','init','--no-scm'])]
(work/'policy-a.txt').write_text('policy version 1\n');(work/'policy-b.txt').write_text('unrelated stable policy\n')
(work/'evaluate.py').write_text("import hashlib,pathlib,sys\na,b,c=map(pathlib.Path,sys.argv[1:])\nb.write_text(hashlib.sha256(a.read_bytes()).hexdigest()+'\\n')\nwith c.open('a') as f:f.write(a.name+'\\n')\n")
for name in ('a','b'):
    commands.append(run(['dvc','stage','add','-n','policy-'+name,'-d','evaluate.py','-d','policy-'+name+'.txt','-o','result-'+name+'.txt','python','evaluate.py','policy-'+name+'.txt','result-'+name+'.txt','executions.log']))
commands.append(run(['dvc','repro']));initial=(work/'executions.log').read_text().splitlines();assert sorted(initial)==['policy-a.txt','policy-b.txt']
before={n:(work/('result-'+n+'.txt')).read_text() for n in ('a','b')}
commands.append(run(['dvc','repro']));assert (work/'executions.log').read_text().splitlines()==initial
(work/'policy-a.txt').write_text('policy version 2\n')
commands.append(run(['dvc','repro']));actual=(work/'executions.log').read_text().splitlines();assert actual[len(initial):]==['policy-a.txt']
after={n:(work/('result-'+n+'.txt')).read_text() for n in ('a','b')};assert before['a']!=after['a'] and before['b']==after['b']
result={'schema':'aegis.capability-comparator-observations.v1','sourceReceiptHash':cases['sourceReceiptHash'],'caseExchangeSha256':hashlib.sha256(source.read_bytes()).hexdigest(),'sqliteVersion':sqlite3.sqlite_version,'sqliteRows':rows,'dvc':{'commands':commands,'before':before,'after':after,'initialExecutions':initial,'finalExecutions':actual,'nativeDependencyReproductionObserved':True,'customHashEvaluator':True},'limitations':['SQL eligibility is authored logic with SQLite storage/query and CSV export, not a native regulatory assessment. CSV is a spreadsheet-compatible handoff, not a tested Excel UI.','DVC test demonstrates native dependency-triggered reproduction of a custom hash stage, not legal mapping, reviewer authorization or model quality.','No comparative speed or accuracy superiority; independent labels absent.']}
(out/'observations.json').write_text(json.dumps(result,indent=2)+'\n')
print('AEGIS_SQL_DVC_CAPABILITIES '+json.dumps({'rows':len(rows),'sqliteVersion':sqlite3.sqlite_version,'dvcInitial':initial,'dvcAfterChange':actual[len(initial):],'sourceReceiptHash':cases['sourceReceiptHash']}))
