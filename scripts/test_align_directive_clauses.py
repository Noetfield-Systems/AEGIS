import unittest
from align_directive_clauses import align,bilingual_review_queue

def c(n,text):return {'id':'CLA-'+n,'section':n,'text':text}

class ClauseAlignmentTests(unittest.TestCase):
    def test_identical_documents_with_repeated_text(self):
        before=[c('1','Review.'),c('2','Review.'),c('3','Retain for 3 years.')]
        rows=align(before,before)
        self.assertEqual(len(rows),len(before))
        self.assertTrue(all(x['status']=='EXACT_UNCHANGED' for x in rows))

    def test_single_known_edit(self):
        before=[c('1','Review.'),c('2','Review.'),c('3','Retain for 3 years.')]
        after=[*before[:2],c('3','Retain for 5 years.')]
        rows=align(before,after)
        self.assertEqual(sum(x['status']=='EXACT_UNCHANGED' for x in rows),2)
        self.assertEqual([(x['beforeId'],x['afterId']) for x in rows if x['status']!='EXACT_UNCHANGED'],[('CLA-3','CLA-3')])
        self.assertTrue(all(not x['semanticEquivalenceAsserted'] for x in rows))

    def test_renumber_and_format(self):
        r=align([c('6.1','6.1 Keep accurate records.'),c('6.2','Check every result.')],[c('8.3','8.3 Keep  accurate records.'),c('6.2','Check every result.')])
        self.assertEqual({x['status'] for x in r},{'RENUMBERED_NORMALIZED_MATCH','EXACT_UNCHANGED'})
    def test_renumber_swap(self):
        r=align([c('1','Preserve evidence.'),c('2','Review outputs.')],[c('1','Review outputs.'),c('2','Preserve evidence.')])
        self.assertEqual(len(r),2)
        self.assertTrue(all(x['status']=='RENUMBERED_NORMALIZED_MATCH' for x in r))
    def test_negation_is_not_format(self):
        r=align([c('1','Retain confidential information.')],[c('1','Do not retain confidential information.')])
        self.assertFalse(any('MATCH' in x['status'] or x['status']=='EXACT_UNCHANGED' for x in r))
        self.assertTrue(all(not x['semanticEquivalenceAsserted'] for x in r))
    def test_duplicate_text_abstains(self):
        r=align([c('1','Review.'),c('2','Review.')],[c('3','Review.'),c('4','Review.')])
        self.assertEqual(len(r),4)
        self.assertTrue(all(x['status'].startswith('UNRESOLVED') for x in r))
    def test_unrelated_text_same_id_is_unresolved(self):
        r=align([c('1','Data integrity.')],[c('1','Emergency exception.')])
        self.assertEqual(r[0]['status'],'SAME_ID_UNRESOLVED_TEXT_CHANGE')
    def test_preserve_numbers_inside_clause(self):
        r=align([c('6.1','6.1 Retain for 3 years.')],[c('6.2','6.2 Retain for 5 years.')])
        self.assertTrue(all(x['status']!='RENUMBERED_NORMALIZED_MATCH' for x in r))

    def test_bilingual_agreement_is_review_only(self):
        def r(a,b):return {'beforeId':a,'afterId':b,'status':'LEXICAL_CHANGE_CANDIDATE_RENUMBERED'}
        q=bilingual_review_queue([{'locale':'en','rows':[r('1','2'),r('3','4'),r('5','6')]},{'locale':'fr','rows':[r('1','2'),r('5','7')]}])
        self.assertEqual([x['status'] for x in q],['BILINGUAL_CANDIDATE_CORROBORATED','SINGLE_LOCALE_ABSTAIN','CONFLICT_REVIEW','CONFLICT_REVIEW'])
        self.assertTrue(all(x['requiresExpertReview'] and not x['semanticEquivalenceAsserted'] for x in q))
    def test_unresolved_rows_never_promoted(self):
        x={'beforeId':'1','afterId':'1','status':'SAME_ID_UNRESOLVED_TEXT_CHANGE'}
        self.assertEqual(bilingual_review_queue([{'locale':'en','rows':[x]},{'locale':'fr','rows':[x]}]),[])

if __name__=='__main__':unittest.main()
