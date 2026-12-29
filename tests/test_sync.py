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

class CollectionParserTests(unittest.TestCase):
    """Exemples synthétiques basés sur la structure publique vérifiée."""
    def setUp(self):
        from bs4 import BeautifulSoup
        self.soup=lambda html:BeautifulSoup(html,"html.parser")
        self.a="a"*40
        self.b="b"*40

    def html(self,kind="mount",lid="123",total=2,ids=None):
        ids=[self.a,self.b] if ids is None else ids
        rows="".join(f'<li class="{kind}__list_icon" data-tooltip_href="/lodestone/character/{lid}/{kind}/tooltip/{i}"></li>' for i in ids)
        return self.soup(f'<div class="character__content selected"><p class="minion__sort__total">Total : <span>{total}</span></p><ul>{rows}</ul></div>')

    def test_keys_stable_across_players_and_types(self):
        for key,kind in sync.COLLECTIONS.items():
            sa,ta,ia=sync.parse_collection(self.html(kind,"123"),key,"123")
            sb,tb,ib=sync.parse_collection(self.html(kind,"456"),key,"456")
            self.assertEqual((sa,ta),("ok",2))
            self.assertEqual((sb,tb),("ok",2))
            self.assertEqual(ia,ib)
            self.assertEqual([i["id"] for i in ia],[self.a,self.b])

    def test_private_is_not_zero(self):
        root=self.soup('<div class="character__content selected"><p class="character__privacy">Cette collection est privée.</p></div>')
        self.assertEqual(sync.parse_collection(root,"mounts","123"),("private",None,[]))

    def test_public_empty_is_confirmed_zero(self):
        self.assertEqual(sync.parse_collection(self.html(total=0,ids=[]),"mounts","123"),("ok",0,[]))

    def test_partial_and_wrong_player_never_complete(self):
        self.assertEqual(sync.parse_collection(self.html(total=3),"mounts","123")[0],"incomplete")
        self.assertEqual(sync.parse_collection(self.html(ids=[self.a,self.a]),"mounts","123")[0],"incomplete")
        self.assertEqual(sync.parse_collection(self.html(lid="456"),"mounts","123"),("incomplete",2,[]))

    def test_absent_total_does_not_imply_zero(self):
        with self.assertRaises(ValueError): sync.parse_collection(self.soup('<div class="character__content selected">Maintenance</div>'),"mounts","123")

    def test_name_cache_shared_and_budget(self):
        prior={"collections":{"mounts":{"items":[{"id":self.a,"name":"Monture test"}]}}}
        names=sync.CollectionNames([prior],budget=1)
        with patch.object(sync,"collection_page",return_value=self.soup('<h4 class="mount__header__label">Autre monture</h4>')) as request,patch.object(sync.time,"sleep"):
            self.assertEqual(names.name(None,"mounts","123",self.a,""),"Monture test")
            self.assertEqual(names.name(None,"mounts","123",self.b,""),"Autre monture")
            self.assertEqual(names.name(None,"mounts","456",self.b,""),"Autre monture")
            self.assertEqual(names.name(None,"minions","456",self.b,""),"")
            self.assertEqual(request.call_count,1)
            self.assertEqual(names.remaining,0)

    def test_private_has_no_previously_cached_items(self):
        private=self.soup('<div class="character__content selected">Collection privée.</div>')
        names=sync.CollectionNames([{"collections":{"mounts":{"items":[{"id":self.a,"name":"Ancienne monture"}]}}}])
        with patch.object(sync,"collection_page",return_value=private):
            result=sync.collect_collection(None,"mounts","123",names)
        self.assertEqual(result["status"],"private")
        self.assertEqual(result["items"],[])
        self.assertIsNone(result["total"])

    def test_unknown_names_preserve_verified_count_and_identity(self):
        names=sync.CollectionNames(budget=0)
        with patch.object(sync,"collection_page",return_value=self.html()):
            result=sync.collect_collection(None,"mounts","123",names)
        self.assertEqual(result["status"],"names_pending")
        self.assertEqual(result["total"],2)
        self.assertEqual(len(result["items"]),2)

if __name__ == "__main__": unittest.main()
