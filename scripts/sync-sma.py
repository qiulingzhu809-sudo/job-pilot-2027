"""Public SMA feed -> normalized, append-preserving local feed -> radar API."""
import argparse
import fcntl
import gzip
from datetime import datetime, date
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import time
from urllib.parse import urlparse
from urllib.request import urlopen, Request
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / '.runtime/sma'
SOURCE = 'https://campus.sma-wiki.cn/campus/campus_recruit.html?channel=bz'

def get(url):
    for attempt in range(3):
        try:
            with urlopen(Request(url, headers={'User-Agent': 'JobRadarFeed/1.0'}), timeout=45) as response:
                return response.read().decode('utf-8')
        except Exception:
            if attempt == 2:
                raise
            time.sleep(2 ** attempt)

def split_top(text):
    parts, buf, depth = [], '', 0
    for c in text:
        if c in '(（': depth += 1
        if c in ')）': depth = max(0, depth - 1)
        if c in ',，、;；\n' and depth == 0:
            if buf.strip(): parts.append(buf.strip())
            buf = ''
        else: buf += c
    if buf.strip(): parts.append(buf.strip())
    return list(dict.fromkeys(parts))

def deadline(raw, today):
    raw = str(raw or '').strip()
    if not raw or raw == '-': return {'raw': raw, 'kind': 'unknown', 'date': None}
    if '招满' in raw or '长期' in raw: return {'raw': raw, 'kind': 'rolling', 'date': None}
    match = re.fullmatch(r'(20\d{2})[-/.年](\d{1,2})[-/.月](\d{1,2})日?', raw)
    if match:
        try:
            value = date(*map(int, match.groups()))
            return {'raw': raw, 'kind': 'expired' if value < today else 'dated', 'date': value.isoformat()}
        except ValueError: pass
    return {'raw': raw, 'kind': 'unparsed', 'date': None}

def track(role):
    for name, pattern in [('前端', '前端|React|Vue'), ('后端', '后端|Java|服务端'), ('算法', '算法|机器学习|AI|大模型'), ('数据', '数据|分析师'), ('测试', '测试|质量'), ('硬件', '硬件|电气|芯片|机械'), ('产品', '产品'), ('运营', '运营|市场|营销'), ('职能', '人力|行政|财务|法务')]:
        if re.search(pattern, role, re.I): return name
    return '其他'

def normalize(row, today):
    company = str(row.get('company') or '').strip()
    batch = str(row.get('batch') or '').strip()
    # Conflicting cohorts are quarantined rather than silently labeled as 2027.
    years = set(re.findall(r'20(2\d)', company))
    if not company or ('27' not in batch and '27' not in years) or years - {'27'}:
        return [], 'cohort_or_company'
    url = str(row.get('appLink') or row.get('sourceLink') or '').strip()
    parsed = urlparse(url)
    if parsed.scheme != 'https' or not parsed.hostname or parsed.username:
        return [], 'invalid_link'
    locations = split_top(str(row.get('location') or ''))
    cities = list(dict.fromkeys(re.sub(r'市$', '', x) for x in locations if x not in ('-', ''))) or ['未知']
    roles = split_top(str(row.get('positions') or '')) or ['招聘方向未公布']
    end = deadline(row.get('deadline'), today)
    updated = str(row.get('fullDate') or '')
    try: date.fromisoformat(updated)
    except ValueError: updated = today.isoformat()
    jobs = []
    for role in roles:
        key = hashlib.sha256(json.dumps([company, role, url], ensure_ascii=False).encode()).hexdigest()[:24]
        jobs.append(dict(
            sourceId=key, company=company, role=role, companyType=row.get('nature') or '未公布',
            industry=row.get('industry') or '未分类', base=cities, track=track(role), tags=['SMA 汇总', track(role)],
            batch=batch, graduationYear=2027, officialUrl=url,
            applyStatus='已截止' if end['kind'] == 'expired' else '待核验', remoteInterview='未公布',
            verifiedAt=updated, duplicateCheck='公司+岗位文字+链接去重', score=0,
            scoreReason='汇总站线索；未进行个人匹配评分或官网核验', deadline=end,
            sourceUpdatedAt=row.get('fullDate'), sourceUrl=SOURCE, sourceLink=row.get('sourceLink'),
            locationScope='company', raw=row,
            notes=f"SMA 汇总线索，未核验独立岗位；城市为公司招聘范围，不代表每个岗位均在这些城市。截止：{end['date'] or end['raw'] or '未公布'}；批次：{batch}；信息来源：{row.get('sourceLink') or SOURCE}"
        ))
    return jobs, None

def atomic(path, data):
    temp = path.with_suffix(path.suffix + '.next')
    temp.write_text(json.dumps(data, ensure_ascii=False), encoding='utf-8')
    temp.replace(path)

def main():
    global OUT
    parser = argparse.ArgumentParser()
    parser.add_argument('--import', dest='import_feed', action='store_true')
    parser.add_argument('--output', type=Path, default=OUT)
    args = parser.parse_args()
    OUT = args.output
    OUT.mkdir(parents=True, exist_ok=True)
    run_lock = (OUT / 'sync.lock').open('a')
    try:
        fcntl.flock(run_lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except BlockingIOError:
        print('Another SMA synchronization is running; skipped.')
        return 1
    stamp = datetime.now(ZoneInfo('Asia/Shanghai'))
    log = {'startedAt': stamp.isoformat(), 'status': 'failed'}
    try:
        html = get(SOURCE)
        match = re.search(r'const META = (\{[^\n]+\});', html)
        if not match: raise ValueError('Source META missing; keep last good feed')
        meta = json.loads(match[1])
        if not meta.get('files'): raise ValueError('Empty manifest')
        rows = []
        for name in meta['files']:
            if not re.fullmatch(r'p\d+\.\d+', name): raise ValueError('Unexpected batch path')
            chunk = json.loads(get('https://campus.sma-wiki.cn/campus/data/' + name + '.json'))
            if not isinstance(chunk, list) or not all(isinstance(r, dict) for r in chunk): raise ValueError('Invalid batch')
            rows.extend(chunk)
            time.sleep(.2)
        if len(rows) + len(meta.get('comm', [])) != meta['total']: raise ValueError(f"Partial feed: {len(rows)} / {meta['total']}")
        current, rejected = {}, []
        for row in rows:
            if row.get('isCommercial'): continue
            jobs, reason = normalize(row, stamp.date())
            if reason: rejected.append({'reason': reason, 'row': row})
            for job in jobs: current.setdefault(job['sourceId'], job)
        if not current: raise ValueError('No valid records; keep last good feed')
        dest = OUT / 'jobs.json'
        compressed = OUT / 'jobs.json.gz'
        previous = json.loads(dest.read_text()) if dest.exists() else json.loads(gzip.decompress(compressed.read_bytes())) if compressed.exists() else {'jobs': []}
        merged = {hashlib.sha256(json.dumps([j['company'], j['role'], j['officialUrl']], ensure_ascii=False).encode()).hexdigest()[:24]: j for j in previous['jobs']}
        # Keep raw snapshots for audit; update current values, never delete missing jobs.
        snapshot = OUT / ('source-' + str(meta['ver']) + '.json.gz')
        if not snapshot.exists(): snapshot.write_bytes(gzip.compress(json.dumps(rows, ensure_ascii=False).encode(), mtime=0))
        added = len(current.keys() - merged.keys())
        changed = sum(merged[k] != v for k, v in current.items() if k in merged)
        # Append new keys only. Existing values and missing historical jobs remain intact.
        for key, job in current.items(): merged.setdefault(key, job)
        atomic(dest, {'source': SOURCE, 'fetchedAt': stamp.isoformat(), 'jobs': list(merged.values())})
        packed = gzip.compress(dest.read_bytes(), mtime=0)
        temporary = compressed.with_suffix('.gz.next')
        temporary.write_bytes(packed)
        temporary.replace(compressed)
        atomic(OUT / 'manifest.json', {'fetchedAt':stamp.isoformat(), 'total':len(merged), 'added':added, 'sha256':hashlib.sha256(packed).hexdigest(), 'file':'jobs.json.gz', 'sourceVersion':str(meta['ver'])})
        atomic(OUT / 'rejected.json', rejected)
        log.update(sourceCount=len(rows), normalizedCount=len(current), added=added, changed=changed, rejected=len(rejected), total=len(merged), stage='downloaded')
        if args.import_feed:
            subprocess.run(['node', str(ROOT / 'scripts/sync-job-feed.mjs')], cwd=ROOT, check=True,
                env={**os.environ, 'JOB_RADAR_URL': os.environ.get('JOB_RADAR_URL', 'http://localhost:3000'), 'JOB_FEED_URL': str(dest), 'JOB_FEED_APPEND_ONLY': '0'}, timeout=1800)
        log.update(status='success', imported=args.import_feed)
    except Exception as exc:
        log['error'] = str(exc)[:500]
    finally:
        log['finishedAt'] = datetime.now(ZoneInfo('Asia/Shanghai')).isoformat()
        with (OUT / 'runs.jsonl').open('a') as f: f.write(json.dumps(log, ensure_ascii=False) + '\n')
        run_lock.close()
        print(json.dumps(log, ensure_ascii=False))
    return 0 if log['status'] == 'success' else 1

if __name__ == '__main__': raise SystemExit(main())
