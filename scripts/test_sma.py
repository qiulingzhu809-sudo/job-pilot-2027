import importlib.util
from pathlib import Path
from datetime import date
import unittest
import tempfile, json, gzip, hashlib
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('sma', Path(__file__).with_name('sync-sma.py'))
sma = importlib.util.module_from_spec(spec)
spec.loader.exec_module(sma)

class CleaningTests(unittest.TestCase):
    def test_cloud_merge_preserves_legacy_and_compressed_history(self):
        rows=[{'company':'测试公司2027','batch':'27届秋招','appLink':'https://example.com/jobs','positions':'前端工程师,后端工程师'}]
        jobs,_=sma.normalize(rows[0],date.today())
        old={**jobs[0],'notes':'用户历史备注'}
        old.pop('deadline')
        with tempfile.TemporaryDirectory() as directory:
            out=Path(directory)
            (out/'jobs.json.gz').write_bytes(gzip.compress(json.dumps({'jobs':[old]}).encode()))
            with patch.object(sma,'get',side_effect=['const META = '+json.dumps({'files':['p1.1'],'total':1,'ver':1})+';',json.dumps(rows)]),patch.object(sma.time,'sleep'),patch('sys.argv',['sync-sma.py','--output',directory]):
                self.assertEqual(sma.main(),0)
            feed=json.loads(gzip.decompress((out/'jobs.json.gz').read_bytes()))
            self.assertEqual(len(feed['jobs']),2)
            self.assertEqual(feed['jobs'][0],old)
            self.assertEqual(json.loads((out/'manifest.json').read_text())['sha256'],hashlib.sha256((out/'jobs.json.gz').read_bytes()).hexdigest())
    def test_failed_source_keeps_last_success(self):
        with tempfile.TemporaryDirectory() as directory:
            dest=Path(directory)/'jobs.json.gz';dest.write_bytes(b'previous-success')
            with patch.object(sma,'get',return_value='invalid source'),patch('sys.argv',['sync-sma.py','--output',directory]):
                self.assertEqual(sma.main(),1)
            self.assertEqual(dest.read_bytes(),b'previous-success')
    def test_nested_role(self):
        self.assertEqual(sma.split_top('应用工程师(深圳,武汉),算法工程师'), ['应用工程师(深圳,武汉)', '算法工程师'])
    def test_no_guessed_year(self):
        self.assertIsNone(sma.deadline('12月31日', date(2026, 12, 8))['date'])
        self.assertEqual(sma.deadline('2026-12-01', date(2026, 12, 8))['kind'], 'expired')
    def test_conflict(self):
        self.assertEqual(sma.normalize({'company': '某公司2028届招聘', 'batch': '27届秋招'}, date.today())[1], 'cohort_or_company')
    def test_scope(self):
        jobs, error = sma.normalize({'company':'某公司2027届招聘','batch':'27届秋招','appLink':'https://example.com/jobs','location':'深圳市,深圳,上海市','positions':'前端工程师,后端工程师'}, date.today())
        self.assertIsNone(error)
        self.assertEqual(len(jobs), 2)
        self.assertEqual(jobs[0]['base'], ['深圳', '上海'])
        self.assertEqual(jobs[0]['applyStatus'], '待核验')
        self.assertEqual(jobs[0]['locationScope'], 'company')

if __name__ == '__main__': unittest.main()
