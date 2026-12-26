"""Regression checks for the published iPhone pairing/capture protocol."""
import unittest
from build import connect, capture, unified, uid, RELEASE

class ShortcutReleaseTests(unittest.TestCase):
    def test_connect_uses_input_not_clipboard(self):
        actions = connect()['WFWorkflowActions']
        self.assertNotIn('getclipboard', str(actions))
        self.assertIn("'Type': 'ExtensionInput'", str(actions[0]))
        request = next(a for a in actions if a['WFWorkflowActionIdentifier'].endswith('downloadurl'))
        self.assertIn(uid('pair-input'), str(request))

    def test_secret_has_six_independent_random_outputs(self):
        actions = connect()['WFWorkflowActions']
        secret = next(a for a in actions if a['WFWorkflowActionParameters']['UUID'] == uid('device-secret'))
        refs = secret['WFWorkflowActionParameters']['WFTextActionText']['Value']['attachmentsByRange'].values()
        self.assertEqual(6, len({r['OutputUUID'] for r in refs}))

    def test_save_only_in_success_branch(self):
        actions = connect()['WFWorkflowActions']
        position = {a['WFWorkflowActionParameters']['UUID']: i for i, a in enumerate(actions)}
        self.assertLess(position[uid('pair-success-if')], position[uid('save-config')])
        self.assertLess(position[uid('save-config')], position[uid('pair-success-else')])
        self.assertNotIn('save-config', str(capture()))

    def test_condition_inputs_use_apples_variable_wrapper(self):
        for workflow in (connect(), capture()):
            for action in workflow['WFWorkflowActions']:
                p = action['WFWorkflowActionParameters']
                if action['WFWorkflowActionIdentifier'].endswith('conditional') and p['WFControlFlowMode'] == 0:
                    self.assertEqual(100, p['WFCondition'])
                    self.assertEqual('Variable', p['WFInput']['Type'])
                    self.assertEqual('WFTextTokenAttachment', p['WFInput']['Variable']['WFSerializationType'])

    def test_background_capture_has_no_picker_and_no_payment_test(self):
        actions = capture()['WFWorkflowActions']
        file = next(a for a in actions if a['WFWorkflowActionIdentifier'].endswith('documentpicker.open'))
        self.assertIs(False, file['WFWorkflowActionParameters']['WFShowFilePicker'])
        request = next(a for a in actions if a['WFWorkflowActionParameters']['UUID'] == uid('test-request'))
        self.assertIn("'string': 'test'", str(request))
        self.assertNotIn("'string': 'message'", str(request))

class UnifiedShortcutTests(unittest.TestCase):
    def test_all_output_references_resolve(self):
        workflow = unified()
        ids = {a['WFWorkflowActionParameters']['UUID'] for a in workflow['WFWorkflowActions']}
        def check(value):
            if isinstance(value, dict):
                if 'OutputUUID' in value: self.assertIn(value['OutputUUID'], ids)
                for v in value.values(): check(v)
            elif isinstance(value, list):
                for v in value: check(v)
        check(workflow)

    def test_pairing_requires_explicit_confirmation_before_network(self):
        actions = unified()['WFWorkflowActions']
        self.assertEqual(8, actions[1]['WFWorkflowActionParameters']['WFCondition'])
        self.assertEqual('olp_', actions[1]['WFWorkflowActionParameters']['WFConditionalActionString'])
        alert = actions[2]
        self.assertTrue(alert['WFWorkflowActionIdentifier'].endswith('alert'))
        self.assertTrue(alert['WFWorkflowActionParameters']['WFAlertActionCancelButtonShown'])
        capture_start = next(i for i,a in enumerate(actions) if a['WFWorkflowActionParameters']['UUID']==uid('has-token-else'))
        self.assertNotIn('is.workflow.actions.alert', str(actions[capture_start:]))

    def test_missing_configuration_is_handled_without_a_picker(self):
        file = next(a for a in unified()['WFWorkflowActions'] if a['WFWorkflowActionIdentifier'].endswith('documentpicker.open'))
        self.assertFalse(file['WFWorkflowActionParameters']['WFShowFilePicker'])
        self.assertFalse(file['WFWorkflowActionParameters']['WFFileErrorIfNotFound'])

class ExplicitConnectionTest(unittest.TestCase):
    def test_capture_sends_original_message_never_configuration_or_prompt(self):
        actions=unified()['WFWorkflowActions']
        self.assertFalse(any(a['WFWorkflowActionIdentifier'].endswith('ask') for a in actions))
        self.assertNotIn('AskEachTime', str(actions))
        request=next(a['WFWorkflowActionParameters'] for a in actions if a['WFWorkflowActionParameters']['UUID']==uid('capture-request'))
        fields=request['WFJSONValues']['Value']['WFDictionaryFieldValueItems']
        message=next(f['WFValue'] for f in fields if f['WFKey']['Value']['string']=='message')
        self.assertIn(uid('pair-input'), str(message))
        self.assertNotIn(uid('read-config'), str(message))
        self.assertNotIn(uid('config'), str(message))


    def test_explicit_test_and_no_implicit_output(self):
        actions=unified()['WFWorkflowActions']
        command=next(a['WFWorkflowActionParameters'] for a in actions if a['WFWorkflowActionParameters']['UUID']==uid('test-command-if'))
        self.assertEqual(4,command['WFCondition'])
        self.assertEqual('oneledger:test',command['WFConditionalActionString'])
        request=next(a for a in actions if a['WFWorkflowActionParameters']['UUID']==uid('explicit-test-request'))
        self.assertIn("'string': 'test'", str(request))
        self.assertNotIn("'string': 'message'", str(request))
        self.assertEqual('is.workflow.actions.nothing',actions[-1]['WFWorkflowActionIdentifier'])
        check=next(a for a in actions if a['WFWorkflowActionParameters']['UUID']==uid('test-confirmed'))
        self.assertEqual('test',check['WFWorkflowActionParameters']['WFDictionaryKey'])

class SenderTest(unittest.TestCase):
    def setUp(self):
        self.actions = unified()['WFWorkflowActions']
        self.at = {a['WFWorkflowActionParameters']['UUID']: i for i, a in enumerate(self.actions)}

    def body(self, name):
        parameters = self.actions[self.at[uid(name)]]['WFWorkflowActionParameters']
        return {f['WFKey']['Value']['string']: f for f in parameters['WFJSONValues']['Value']['WFDictionaryFieldValueItems']}

    def test_sender_is_read_from_the_message_itself(self):
        value = self.actions[self.at[uid('message-sender')]]['WFWorkflowActionParameters']['WFTextActionText']['Value']['attachmentsByRange']['{0, 1}']
        self.assertEqual('ExtensionInput', value['Type'])
        self.assertEqual({'Type': 'WFPropertyVariableAggrandizement', 'PropertyName': 'Sender'}, value['Aggrandizements'][0])

    def test_sender_goes_inside_metadata_which_older_servers_accept(self):
        body = self.body('capture-request')
        self.assertEqual({'op', 'message', 'client_version', 'metadata'}, set(body))
        self.assertEqual(1, body['metadata']['WFItemType'])
        inner = body['metadata']['WFValue']['Value']['Value']['WFDictionaryFieldValueItems']
        self.assertEqual(['sender'], [f['WFKey']['Value']['string'] for f in inner])
        self.assertIn(uid('message-sender'), str(inner))

    def test_sender_is_read_only_for_a_financial_message_and_sent_nowhere_else(self):
        self.assertLess(self.at[uid('has-message-if')], self.at[uid('message-sender')])
        self.assertLess(self.at[uid('message-sender')], self.at[uid('capture-request')])
        others = [a for a in self.actions if a['WFWorkflowActionParameters']['UUID'] not in (uid('message-sender'), uid('capture-request'))]
        self.assertNotIn(uid('message-sender'), str(others))

class BuiltInAutomationTest(unittest.TestCase):
    def test_ships_one_message_contains_rwf_trigger(self):
        triggers = unified()['WFWorkflowTriggers']
        self.assertEqual(['WFMessageTrigger'], [t['WFTriggerIdentifier'] for t in triggers])
        parameters = triggers[0]['WFTriggerSerializedParameters']
        rows = parameters['WFMessageConditions']['Value']['WFActionParameterFilterTemplates']
        self.assertEqual([{'Operator': 1, 'Property': 'Message', 'Removable': False, 'Values': {'Text': 'RWF'}}], rows)
        self.assertNotIn('__enabled__', parameters)

    def test_the_add_screen_offers_the_switch_and_never_claims_it_is_on(self):
        result = unified()
        question, = result['WFWorkflowImportQuestions']
        self.assertEqual(('Trigger', '__enabled__'), (question['Category'], question['ParameterKey']))
        self.assertEqual(result['WFWorkflowTriggers'][0]['WFTriggerUUID'], question['TriggerUUID'])
        self.assertNotIn('DefaultValue', question)

    def test_release_version_is_sent_everywhere(self):
        text = str(unified())
        self.assertIn(RELEASE, text)
        self.assertNotIn('3.1.0', text)

    def test_a_real_message_always_reports_what_happened(self):
        actions = unified()['WFWorkflowActions']
        position = {a['WFWorkflowActionParameters']['UUID']: i for i, a in enumerate(actions)}
        order = ['capture-request', 'capture-status', 'sent-if', 'sent-notice', 'sent-else', 'not-sent-notice', 'sent-end', 'has-message-else']
        self.assertEqual(sorted(position[uid(n)] for n in order), [position[uid(n)] for n in order])
        status = actions[position[uid('capture-status')]]['WFWorkflowActionParameters']
        self.assertEqual('status', status['WFDictionaryKey'])

    def test_message_check_uses_proven_conditions_and_reads_input_as_text(self):
        actions = unified()['WFWorkflowActions']
        self.assertNotIn('text.match', str(actions))
        check = next(a['WFWorkflowActionParameters'] for a in actions if a['WFWorkflowActionParameters']['UUID'] == uid('has-message-if'))
        self.assertEqual((99, 'RWF'), (check['WFCondition'], check['WFConditionalActionString']))
        self.assertEqual(uid('pair-input'), check['WFInput']['Variable']['Value']['OutputUUID'])
        shown = next(a['WFWorkflowActionParameters']['WFNotificationActionBody'] for a in actions if a['WFWorkflowActionParameters']['UUID'] == uid('no-message'))
        self.assertEqual(uid('pair-input'), next(iter(shown['Value']['attachmentsByRange'].values()))['OutputUUID'])
        first = actions[0]['WFWorkflowActionParameters']['WFTextActionText']['Value']['attachmentsByRange']['{0, 1}']
        self.assertEqual('ExtensionInput', first['Type'])
        self.assertEqual([{'Type': 'WFCoercionVariableAggrandizement', 'CoercionItemClass': 'WFStringContentItem'}], first['Aggrandizements'])

    def test_legacy_shortcuts_gain_no_trigger(self):
        for workflow in (connect(), capture()):
            self.assertNotIn('WFWorkflowTriggers', workflow)

if __name__ == '__main__': unittest.main()
