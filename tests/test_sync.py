"""Tests locaux de l'isolation et de la migration, sans requête réseau."""
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
import sync

class SyncTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)
        self.dir = self.root / "data/lodestone"
        self.patches = [patch.object(sync, "ROOT", self.root), patch.object(sync,"DIR",self.dir)]
        for p in self.patches: p.start()
    def tearDown(self):
        for p in self.patches: p.stop()
        self.temp.cleanup()
    def test_hq_and_history_migration(self):
        old={"name":"Original","jobs":{"Mage blanc":50},"gear_by_job":{"":{"items":[]},"Mage blanc":{"items":[{"name":"Bâton \ue03c"}],"history":[{"items":[{"name":"Ancien \ue03d"}]}]*24}}}
        sync.write(self.root/"character.json",old)
        d=sync.cached("profil1","63154780")
        self.assertNotIn("",d["gear_by_job"])
        self.assertEqual(d["gear_by_job"]["Mage blanc"]["items"][0],{"name":"Bâton","hq":True})
        self.assertEqual(len(d["gear_by_job"]["Mage blanc"]["history"]),20)
        self.assertEqual(d["gear_by_job"]["Mage blanc"]["history"][0]["items"][0]["name"],"Ancien")
    def test_error_uses_same_id_cache(self):
        old={**sync.empty("profil1","123"),"name":"Original","updated":"2026-12-27T12:00:00+00:00","jobs":{"Mage blanc":50},"recentChanges":[{"kind":"level"}]}
        sync.write(self.dir/"profil1.json",old)
        with patch.object(sync,"collect",side_effect=RuntimeError("timeout")):
            d=sync.sync_profile("profil1","123",None)
        self.assertEqual(d["syncStatus"],"erreur_cache")
        self.assertEqual(d["updated"],old["updated"])
        self.assertEqual(d["jobs"],old["jobs"])
        self.assertEqual(d["recentChanges"],old["recentChanges"])
        self.assertIn("timeout",d["syncError"])
        self.assertTrue(d["lastChecked"])
    def test_changed_id_never_shows_other_character(self):
        sync.write(self.dir/"profil2.json",{**sync.empty("profil2","123"),"name":"A","jobs":{"Mage blanc":50}})
        with patch.object(sync,"collect",side_effect=RuntimeError("timeout")):
            d=sync.sync_profile("profil2","456",None)
        self.assertEqual(d["name"],"")
        self.assertEqual(d["jobs"],{})
        self.assertEqual(d["lodestoneId"],"456")
    def test_nonconfigured_no_request(self):
        with patch.object(sync,"collect") as collect:
            d=sync.sync_profile("profil3","",None)
        collect.assert_not_called()
        self.assertEqual(d["syncStatus"],"non_configure")
    def test_next_profile_continues_after_failure(self):
        def collector(session,pid,lid,old):
            if pid=="profil1": raise RuntimeError("maintenance")
            return {**sync.empty(pid,lid),"name":"Ami","syncStatus":"ok"}
        with patch.object(sync,"collect",side_effect=collector):
            a=sync.sync_profile("profil1","123",None)
            b=sync.sync_profile("profil2","456",None)
        self.assertEqual(a["syncStatus"],"erreur_cache")
        self.assertEqual(b["name"],"Ami")
        self.assertEqual(json.loads((self.dir/"profil1.json").read_text())["lodestoneId"],"123")
        self.assertEqual(json.loads((self.dir/"profil2.json").read_text())["lodestoneId"],"456")

if __name__ == "__main__": unittest.main()

class ParserTests(unittest.TestCase):
    def test_scoped_jobs_and_icon(self):
        try:
            from bs4 import BeautifulSoup
        except ImportError:
            self.skipTest("BeautifulSoup indisponible")
        j=BeautifulSoup('''
          <ul class="character__job"><li><span class="character__job__name">Mage blanc</span><span class="character__job__level">50</span><img src="/icon/whm.png" alt="Mage blanc"></li></ul>
          <ul><li><span class="character__job__level">99</span><img alt="Faute de structure"></li></ul>
        ''','html.parser')
        p=BeautifulSoup('<div class="character__class_icon"><img src="/icon/whm.png"></div>','html.parser')
        jobs=sync.parse_jobs(j)
        self.assertEqual(jobs,{"Mage blanc":50})
        self.assertEqual(sync.active_job(p,j,jobs),"Mage blanc")
