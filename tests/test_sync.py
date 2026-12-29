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

class Upgrade66Tests(unittest.TestCase):
    def setUp(self):
        from bs4 import BeautifulSoup
        self.soup=lambda s:BeautifulSoup(s,"html.parser")
    def test_collection_icon_allowed_only_official(self):
        root=self.soup('<div class="character__content selected"><p class="minion__sort__total"><span>2</span></p>'+
          '<li class="mount__list_icon" data-tooltip_href="/lodestone/character/123/mount/tooltip/'+'a'*40+'"><img src="https://img2.finalfantasyxiv.com/a.png"></li>'+
          '<li class="mount__list_icon" data-tooltip_href="/lodestone/character/123/mount/tooltip/'+'b'*40+'"><img src="https://evil.example/a.png"></li></div>')
        state,total,items=sync.parse_collection(root,"mounts","123")
        self.assertEqual((state,total),("ok",2))
        self.assertEqual(items[0]["icon"],"https://img2.finalfantasyxiv.com/a.png")
        self.assertNotIn("icon",items[1])
        self.assertEqual(sync.official_icon(""),"")
    def test_catalogue_sanitization(self):
        item={"id":3,"name":"Chocobo","image":"https://ffxivcollect.com/images/mounts/large/3.png","icon":"https://evil.test/x.png","patch":"2.0","sources":[{"type":"Quête","text":"Ma monture"}]}
        result=sync.parse_catalog({"results":[item,{"id":"4","name":"Bad"}]})
        self.assertEqual(len(result),1)
        self.assertEqual(result[0]["sources"][0]["text"],"Ma monture")
        self.assertEqual(result[0]["icon"],"")
        self.assertTrue(result[0]["image"].startswith("https://ffxivcollect.com"))
        with self.assertRaises(ValueError):sync.parse_catalog({"results":[]})
    def page(self, ids, pagination="",lid="123"):
        return self.soup('<div class="character__content selected">'+''.join(f'<a href="/lodestone/character/{lid}/achievement/detail/{i}/">Haut fait {i}</a>' for i in ids)+'</div>'+pagination)
    def test_achievement_pagination_and_privacy(self):
        pages=[self.page([1,2],'<a href="?page=2">Suivant</a> Page 1 sur 2'),self.page([3],'<a href="?page=1">Précédent</a> Page 2 sur 2')]
        with patch.object(sync,"collection_page",side_effect=pages) as fetch,patch.object(sync.time,"sleep"):
            result=sync.collect_achievements(None,"123")
        self.assertEqual(result["status"],"ok")
        self.assertEqual(result["total"],3)
        self.assertTrue(fetch.call_args_list[1].args[1].endswith("?page=2"))
        with patch.object(sync,"collection_page",return_value=pages[0]):
            partial=sync.collect_achievements(None,"123",page_limit=1)
        self.assertEqual(partial["status"],"incomplete")
        self.assertIsNone(partial["total"])
        with patch.object(sync,"collection_page",return_value=self.soup('<div class="character__content selected">Hauts faits privés.</div>')):
            private=sync.collect_achievements(None,"123")
        self.assertEqual(private["status"],"private")
        self.assertEqual(private["items"],[])
        self.assertEqual(sync.parse_achievements(self.page([1],lid="456"),"123")[0],"unavailable")
    def test_catalogue_failure_preserves_cache(self):
        with tempfile.TemporaryDirectory() as path:
            root=Path(path)
            old={"mounts":{"status":"ok","updated":"2020-01-01T00:00:00+00:00","items":[{"id":3,"name":"Exemple"}]}}
            sync.write(root/"catalog.json",old)
            class Unavailable:
                def get(self,*args,**kwargs):raise RuntimeError("offline")
            with patch.object(sync,"DIR",root):sync.refresh_catalog(Unavailable())
            result=sync.read(root/"catalog.json")
            self.assertEqual(result["mounts"]["status"],"cache")
            self.assertEqual(result["mounts"]["items"],old["mounts"]["items"])
            self.assertEqual(result["minions"]["status"],"unavailable")
    def test_observation_daily_dedup_and_private_removal(self):
        old={"progressHistory":[{"date":"2026-12-28","jobs":{"Mage blanc":49},"mounts":2,"minions":3},{"date":"2026-12-29","jobs":{"Mage blanc":49},"mounts":2}]}
        result={**sync.empty("profil1","123"),"syncStatus":"ok","jobs":{"Mage blanc":50},"collections":{"mounts":{"status":"ok","total":3},"minions":{"status":"unavailable","total":None}}}
        result["privacy"]["jobs"]="public"
        with patch.object(sync,"now",return_value="2026-12-29T20:00:00+00:00"):
            samples=sync.progress_history(result,old)
        self.assertEqual(len(samples),2)
        self.assertEqual(samples[1]["jobs"]["Mage blanc"],50)
        self.assertEqual(samples[1]["mounts"],3)
        self.assertEqual(samples[0]["minions"],3)
        result["privacy"]["jobs"]="private"
        result["collections"]["mounts"]={"status":"private","total":None}
        with patch.object(sync,"now",return_value="2026-12-29T20:00:00+00:00"):
            samples=sync.progress_history(result,old)
        self.assertTrue(all("mounts" not in x and "jobs" not in x for x in samples))
    def test_new_optional_features_do_not_break_profile_sync(self):
        with tempfile.TemporaryDirectory() as path:
            root=Path(path)
            raw={**sync.empty("profil1","123"),"syncStatus":"ok","name":"Test","jobs":{"Mage blanc":50}}
            with patch.object(sync,"ROOT",root),patch.object(sync,"DIR",root/"data"),patch.object(sync,"collect",return_value=raw),patch.object(sync,"collect_collections",return_value={"mounts":{"status":"ok","total":3}}),patch.object(sync,"collect_achievements",side_effect=RuntimeError("timeout")):
                d=sync.sync_profile("profil1","123",object())
            self.assertEqual(d["syncStatus"],"ok")
            self.assertEqual(d["jobs"]["Mage blanc"],50)
            self.assertEqual(d["collections"]["mounts"]["total"],3)
            self.assertEqual(d["achievements"]["status"],"unavailable")

class Upgrade67Tests(unittest.TestCase):
    def setUp(self):
        from bs4 import BeautifulSoup
        self.soup=lambda s:BeautifulSoup(s,"html.parser")
    def sample(self, ids, count=3, points=25, page=1, pages=2, lid="123"):
        # Minimal synthetic markup based on the actual Lodestone history structure.
        entries="".join(f'<li class="entry"><a href="/lodestone/character/{lid}/achievement/detail/{i}/" class="entry__achievement"><div class="entry__achievement__item"><img src="https://lds-img.finalfantasyxiv.com/test.png"></div><div class="entry__achievement--history"><time class="entry__activity__time"><span>-</span><script>document.getElementById("foo").innerHTML = ldst_strftime(1798518600, "YMD");</script></time><p class="entry__activity__txt">Haut fait Personnage "Test {i}" accompli.</p></div></a></li>' for i in ids)
        return self.soup(f'<div class="character__content selected" id="anchor_achievement"><p class="achievement__point">{points}</p><div class="parts__total">{count} articles</div><li class="btn__pager__current">Page {page} / {pages}</li><ul>{entries}</ul></div>')
    def test_items_metadata_and_date(self):
        root=self.sample([1,2])
        state,items,pages=sync.parse_achievements(root,"123")
        self.assertEqual(state,"ok")
        self.assertEqual(len(items),2)
        self.assertEqual(pages,[2])
        self.assertEqual(items[0]["name"],"Test 1")
        self.assertEqual(items[0]["category"],"Personnage")
        self.assertEqual(items[0]["obtainedAt"],"2026-12-29T04:30:00+00:00")
        self.assertEqual(sync.achievement_meta(root),{"reportedTotal":3,"points":25})
    def test_complete_and_partial_points(self):
        first=self.sample([1,2])
        second=self.sample([3],page=2)
        with patch.object(sync,"collection_page",side_effect=[first,second]),patch.object(sync.time,"sleep"):
            c=sync.collect_achievements(None,"123")
        self.assertEqual((c["status"],c["total"],c["reportedTotal"],c["points"]),("ok",3,3,25))
        with patch.object(sync,"collection_page",return_value=first):
            c=sync.collect_achievements(None,"123",page_limit=1)
        self.assertEqual(c["status"],"incomplete")
        self.assertIsNone(c["total"])
        self.assertEqual(c["points"],25)
        self.assertEqual(c["reportedTotal"],3)
    def test_mismatch_is_not_complete(self):
        with patch.object(sync,"collection_page",side_effect=[self.sample([1,2]),self.sample([3],count=4,page=2)]),patch.object(sync.time,"sleep"):
            c=sync.collect_achievements(None,"123")
        self.assertEqual(c["status"],"incomplete")
        self.assertIsNone(c["total"])
    def test_private_and_zero_counters(self):
        private=self.soup('<div class="character__content selected">Vous n’avez pas accès à cette page.</div>')
        with patch.object(sync,"collection_page",return_value=private):
            c=sync.collect_achievements(None,"123")
        self.assertEqual(c["status"],"private")
        self.assertIsNone(c["points"])
        with patch.object(sync,"collection_page",return_value=self.sample([],count=0,points=0,page=1,pages=1)):
            c=sync.collect_achievements(None,"123")
        self.assertEqual((c["status"],c["points"],c["total"]),("ok",0,0))
    def test_points_history_privacy(self):
        old={"progressHistory":[{"date":"2026-12-28","achievementPoints":20,"achievements":2}]}
        d={**sync.empty("profil1","123"),"syncStatus":"ok","achievements":{"status":"incomplete","total":None,"points":25}}
        with patch.object(sync,"now",return_value="2026-12-29T20:00:00+00:00"):
            history=sync.progress_history(d,old)
            self.assertEqual(history[-1]["achievementPoints"],25)
            self.assertNotIn("achievements",history[-1])
            d["achievements"]={"status":"private","points":None}
            history=sync.progress_history(d,old)
            self.assertTrue(all("achievementPoints" not in x for x in history))

class Upgrade68Tests(unittest.TestCase):
    def test_adaptive_gear_from_legacy_name_or_tooltip(self):
        self.assertTrue(sync.clean_item({"name":"Boucle d’oreille de Halone", "ilvl":690})["adaptiveIlvl"])
        self.assertTrue(sync.adaptive_ilvl("Nouvel objet", "Le niveau d'objet et les bonus d'attributs varient en fonction du niveau et de la classe ou du job du personnage."))
        self.assertTrue(sync.adaptive_ilvl("New Item", "Attributes and item level vary according to class/job and current level when equipped."))
        self.assertFalse(sync.adaptive_ilvl("Boucles d'oreilles de néophyte", "Niveau d'objet 5"))
        self.assertNotIn("adaptiveIlvl", sync.clean_item({"name":"Bague ordinaire", "ilvl":115}))

if __name__ == "__main__": unittest.main()
