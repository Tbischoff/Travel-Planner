import unittest
from unittest.mock import Mock, call
from offline_map_maintenance import maintain, safe_key
KEY="aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa/bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb.pmtiles"
class MaintenanceTests(unittest.TestCase):
    def api(self):
        api=Mock()
        api.stale_processing.return_value=[]
        api.pending.return_value=[dict(object_key=KEY,reason="covered",size_bytes=100)]
        return api
    def test_dry_run_no_mutation(self):
        a=self.api()
        a.rpc.return_value=[dict(object_key=KEY,reason="covered",size_bytes=100)]
        maintain(a)
        a.rpc.assert_called_once_with("offline_map_cleanup_plan")
        a.remove.assert_not_called()
    def test_protected_never_removed(self):
        a=self.api()
        a.rpc.side_effect=[[],0,False,False]
        maintain(a,True)
        a.remove.assert_not_called()
    def test_delete_requires_live_check_and_confirmation(self):
        a=self.api()
        a.rpc.side_effect=[[],0,False,True,True]
        maintain(a,True)
        a.remove.assert_called_once_with(KEY)
        self.assertIn(call("offline_map_cleanup_allowed",p_key=KEY),a.rpc.call_args_list)
    def test_already_absent(self):
        a=self.api()
        a.rpc.side_effect=[[],0,True]
        maintain(a,True)
        a.remove.assert_not_called()
    def test_processing_requires_terminal_run(self):
        a=self.api()
        a.pending.return_value=[]
        a.stale_processing.return_value=[dict(id="job",github_run_id=123)]
        a.terminal_run.return_value=False
        a.rpc.side_effect=[[],0]
        maintain(a,True)
        a.terminal_run.assert_called_once_with(123)
        self.assertNotIn(call("expire_offline_map_processing",p_job="job",p_run=123),a.rpc.call_args_list)
    def test_processing_terminal_run_is_reconciled(self):
        a=self.api()
        a.pending.return_value=[]
        a.stale_processing.return_value=[dict(id="job",github_run_id=123)]
        a.terminal_run.return_value=True
        a.rpc.side_effect=[[],0,True]
        maintain(a,True)
        self.assertIn(call("expire_offline_map_processing",p_job="job",p_run=123),a.rpc.call_args_list)
    def test_reject_unsafe_path(self):
        with self.assertRaises(ValueError):
            safe_key("../other/file.pmtiles")
if __name__=="__main__":
    unittest.main()
