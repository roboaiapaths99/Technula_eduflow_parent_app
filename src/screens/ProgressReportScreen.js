import React, { useState, useEffect, useMemo } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator, Platform
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { parentApi, formatUserError } from '../api';
import SmoothAreaChart from '../components/SmoothAreaChart';

const C = {
  primary: '#6550D9',
  navy: '#14243D',
  deep: '#25234F',
  bg: '#F7F8FC',
  card: '#FFFFFF',
  muted: '#64748B',
  green: '#059669',
  greenBg: '#ECFDF5',
  amber: '#B45309',
  amberBg: '#FFFBEB',
  red: '#C24141',
  redBg: '#FEF2F2',
  lavender: '#EEEBFC',
  border: '#E5E7F0',
};

const LABELS = {
  en: {
    back: 'Back',
    title: 'Progress Report',
    s1: "How are my child's marks?",
    s2: 'Is my child attending school regularly?',
    s3: 'Where does my child need help?',
    s4: 'What can I do to help?',
    prev: 'Previous',
    curr: 'Current',
    change: 'Change',
    present: 'Present',
    absent: 'Absent',
    leave: 'Leave',
    showDates: 'View Attendance Dates',
    hideDates: 'Hide Attendance Dates',
    talkTeacher: 'Talk to Teacher',
    bestSubjects: 'Best-Performing Subjects',
    practiceSubjects: 'Needs More Practice',
    recordedNote: 'Based on recorded school days so far (not full year).',
  },
  hi: {
    back: 'वापस',
    title: 'प्रगति रिपोर्ट',
    s1: 'मेरे बच्चे के अंक कैसे हैं?',
    s2: 'क्या बच्चा नियमित स्कूल जा रहा है?',
    s3: 'बच्चे को कहाँ मदद की ज़रूरत है?',
    s4: 'मैं मदद के लिए क्या कर सकता हूँ?',
    prev: 'पिछला',
    curr: 'वर्तमान',
    change: 'बदलाव',
    present: 'उपस्थित',
    absent: 'अनुपस्थित',
    leave: 'छुट्टी',
    showDates: 'उपस्थिति की तारीखें देखें',
    hideDates: 'तारीखें छुपाएं',
    talkTeacher: 'शिक्षक से बात करें',
    bestSubjects: 'सबसे अच्छे विषय',
    practiceSubjects: 'अधिक अभ्यास वाले विषय',
    recordedNote: 'यह अभी तक दर्ज स्कूल दिनों पर आधारित है।',
  },
};

export default function ProgressReportScreen({ activeChild, onBack, onNavigate }) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [progress, setProgress] = useState(null);
  const [selectedExamId, setSelectedExamId] = useState(null);
  const [examScope, setExamScope] = useState('recent2');
  const [showDates, setShowDates] = useState(false);
  const [lang, setLang] = useState('en');

  const studentId = activeChild?.student_id;
  const t = LABELS[lang] || LABELS.en;

  useEffect(() => {
    setProgress(null);
    setError(null);
    setSelectedExamId(null);
    setShowDates(false);
    if (!studentId) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    parentApi
      .getStudentProgressAnalytics(studentId)
      .then((res) => { if (!cancelled) setProgress(res); })
      .catch((err) => { if (!cancelled) setError(formatUserError(err, 'Unable to load progress report.')); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [studentId]);

  const acad = progress?.academic || {};
  const att = progress?.attendance || {};
  const ai = progress?.ai_insights || {};
  const exams = acad.exam_history || [];

  const activeExamIdx = useMemo(() => {
    if (!exams.length) return -1;
    if (!selectedExamId) return exams.length - 1;
    const idx = exams.findIndex((e) => e.exam_id === selectedExamId);
    return idx >= 0 ? idx : exams.length - 1;
  }, [exams, selectedExamId]);

  const activeExam = activeExamIdx >= 0 ? exams[activeExamIdx] : null;
  const prevExam = activeExamIdx > 0 ? exams[activeExamIdx - 1] : null;

  const subjectRows = useMemo(() => {
    if (!activeExam) return [];
    const prevMap = {};
    if (prevExam) {
      for (const ps of prevExam.subjects || []) {
        prevMap[ps.subject_id] = ps;
      }
    }
    return (activeExam.subjects || []).map((cs) => {
      const ps = prevMap[cs.subject_id];
      const sameMax = ps && cs.max_marks && ps.max_marks && Math.abs(cs.max_marks - ps.max_marks) < 0.01;
      let changeTxt = '—';
      let changeColor = C.muted;
      if (ps && cs.obtained != null && ps.obtained != null) {
        if (sameMax) {
          const diff = Number((cs.obtained - ps.obtained).toFixed(1));
          changeTxt = diff > 0 ? `+${diff}` : `${diff}`;
          changeColor = diff > 0 ? C.green : (diff < 0 ? C.red : C.muted);
        } else if (cs.percentage != null && ps.percentage != null) {
          const diffP = Number((cs.percentage - ps.percentage).toFixed(0));
          changeTxt = diffP > 0 ? `+${diffP}%` : `${diffP}%`;
          changeColor = diffP > 0 ? C.green : (diffP < 0 ? C.red : C.muted);
        }
      }
      return {
        id: cs.subject_id,
        name: cs.subject,
        prevTxt: ps && ps.obtained != null ? `${ps.obtained}/${ps.max_marks}` : (ps ? ps.entry_status : '—'),
        currTxt: cs.obtained != null ? `${cs.obtained}/${cs.max_marks}` : cs.entry_status,
        changeTxt,
        changeColor,
      };
    });
  }, [activeExam, prevExam]);

  const highlights = (ai.insights || []).slice(0, 3);
  const recs = (ai.recommendations || []).slice(0, 3);

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      {/* Fixed Full-Screen Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={onBack} style={styles.backBtn} activeOpacity={0.75}>
          <View style={styles.backArrow} />
          <Text style={styles.backTxt}>{t.back}</Text>
        </TouchableOpacity>
        <View style={{ flex: 1, marginLeft: 10 }}>
          <Text style={styles.headerTitle} numberOfLines={1}>
            {progress?.student?.name || activeChild?.name || t.title}
          </Text>
          <Text style={styles.headerSub} numberOfLines={1}>
            Class {progress?.student?.grade || activeChild?.grade}-{progress?.student?.section || activeChild?.section} • Session {progress?.academic_year || '—'}
          </Text>
        </View>
        <TouchableOpacity
          onPress={() => setLang((l) => (l === 'en' ? 'hi' : 'en'))}
          style={styles.langBtn}
          activeOpacity={0.8}
        >
          <Text style={styles.langTxt}>{lang === 'en' ? 'हिंदी' : 'EN'}</Text>
        </TouchableOpacity>
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={C.primary} />
          <Text style={styles.loadingTxt}>Loading progress report...</Text>
        </View>
      ) : error ? (
        <View style={styles.center}>
          <Text style={{ color: C.red, fontWeight: '700', textAlign: 'center' }}>{error}</Text>
        </View>
      ) : (
        <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
          {/* 1. How are my child's marks? */}
          <View style={styles.card}>
            <Text style={styles.secTitle}>{t.s1}</Text>

            {(acad.line_graph || []).length > 0 && (() => {
              const allPts = acad.line_graph || [];
              const visiblePts = examScope === 'all' ? allPts : allPts.slice(-2);
              return (
                <View style={{ marginTop: 10, marginBottom: 6 }}>
                  {allPts.length >= 2 && (
                    <View style={styles.filterRow}>
                      <Text style={styles.filterCaption}>
                        {examScope === 'all' ? `All ${allPts.length} Exams` : 'Last 2 Exams'}
                      </Text>
                      <View style={styles.filterPillGroup}>
                        <TouchableOpacity
                          onPress={() => setExamScope('recent2')}
                          activeOpacity={0.8}
                          style={[styles.filterPill, examScope === 'recent2' && styles.filterPillActive]}
                        >
                          <Text style={[styles.filterPillTxt, examScope === 'recent2' && styles.filterPillTxtActive]}>
                            Recent 2
                          </Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          onPress={() => setExamScope('all')}
                          activeOpacity={0.8}
                          style={[styles.filterPill, examScope === 'all' && styles.filterPillActive]}
                        >
                          <Text style={[styles.filterPillTxt, examScope === 'all' && styles.filterPillTxtActive]}>
                            All Exams ({allPts.length})
                          </Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  )}
                  <SmoothAreaChart
                    points={visiblePts}
                    showPointLabels={examScope !== 'all'}
                    showXAxisLabels={examScope !== 'all'}
                  />
                </View>
              );
            })()}

            {exams.length > 0 && (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, marginTop: 10, marginBottom: 12 }}>
                {exams.map((ex) => {
                  const sel = activeExam && ex.exam_id === activeExam.exam_id;
                  return (
                    <TouchableOpacity
                      key={ex.exam_id}
                      onPress={() => setSelectedExamId(ex.exam_id)}
                      style={[styles.examChip, sel && styles.examChipActive]}
                    >
                      <Text style={[styles.examChipTxt, sel && styles.examChipTxtActive]}>{ex.exam_name}</Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            )}

            {activeExam ? (
              <>
                <View style={styles.overallBox}>
                  <View>
                    <Text style={styles.overallVal}>
                      {activeExam.obtained != null ? `${activeExam.obtained} / ${activeExam.max_marks}` : 'Pending'}
                    </Text>
                    <Text style={styles.overallSub}>
                      {activeExam.percentage != null ? `${activeExam.percentage}% • Grade ${activeExam.grade}` : 'Marks not yet published'}
                    </Text>
                  </View>
                  {prevExam && activeExam.percentage != null && prevExam.percentage != null && (
                    <View style={[styles.deltaTag, { backgroundColor: activeExam.percentage >= prevExam.percentage ? C.greenBg : C.redBg }]}>
                      <Text style={[styles.deltaTagTxt, { color: activeExam.percentage >= prevExam.percentage ? C.green : C.red }]}>
                        {activeExam.percentage >= prevExam.percentage
                          ? `+${(activeExam.percentage - prevExam.percentage).toFixed(0)}% vs ${prevExam.exam_name}`
                          : `${(activeExam.percentage - prevExam.percentage).toFixed(0)}% vs ${prevExam.exam_name}`}
                      </Text>
                    </View>
                  )}
                </View>

                {/* Simple Subject Table */}
                <View style={styles.tblHeader}>
                  <Text style={[styles.tblH, { flex: 1.6 }]}>Subject</Text>
                  <Text style={[styles.tblH, { flex: 0.9, textAlign: 'right' }]}>{t.prev}</Text>
                  <Text style={[styles.tblH, { flex: 0.9, textAlign: 'right' }]}>{t.curr}</Text>
                  <Text style={[styles.tblH, { flex: 0.7, textAlign: 'right' }]}>{t.change}</Text>
                </View>
                {subjectRows.map((row) => (
                  <View key={row.id} style={styles.tblRow}>
                    <Text style={[styles.tblCellBold, { flex: 1.6 }]}>{row.name}</Text>
                    <Text style={[styles.tblCellMuted, { flex: 0.9, textAlign: 'right' }]}>{row.prevTxt}</Text>
                    <Text style={[styles.tblCellBold, { flex: 0.9, textAlign: 'right' }]}>{row.currTxt}</Text>
                    <Text style={[styles.tblCellBold, { flex: 0.7, textAlign: 'right', color: row.changeColor }]}>{row.changeTxt}</Text>
                  </View>
                ))}
              </>
            ) : (
              <Text style={styles.emptyTxt}>No published examination marks yet.</Text>
            )}
          </View>

          {/* 2. Is my child attending school regularly? */}
          <View style={styles.card}>
            <Text style={styles.secTitle}>{t.s2}</Text>
            <View style={styles.attHeroRow}>
              <Text style={[styles.attBigPct, { color: att.low_attendance_flag ? C.red : C.green }]}>
                {att.latest_percentage != null ? `${att.latest_percentage}%` : '--'}
              </Text>
              <View style={{ flex: 1, marginLeft: 14 }}>
                <Text style={styles.attCounts}>
                  {t.present}: {att.present_days || 0}  •  {t.absent}: {att.absent_days || 0}  •  {t.leave}: {att.leave_days || 0}
                </Text>
                <Text style={styles.noteTxt}>{t.recordedNote}</Text>
              </View>
            </View>

            {(att.monthly_trend || []).length > 0 && (
              <SmoothAreaChart
                height={112}
                points={(att.monthly_trend || []).map((m) => ({
                  label: String(m.label || m.month || '').split(' ')[0],
                  value: Number(m.percentage || 0),
                  obtained: m.present,
                  max_marks: m.working_days,
                  date: m.label,
                }))}
                detailFormatter={(pt) =>
                  `${pt.date || pt.label}: ${Math.round(pt.value)}% (${pt.obtained}/${pt.max_marks} days)`
                }
              />
            )}

            {(att.history || []).length > 0 && (
              <>
                <TouchableOpacity onPress={() => setShowDates((s) => !s)} style={styles.expandBtn}>
                  <Text style={styles.expandBtnTxt}>{showDates ? t.hideDates : t.showDates}</Text>
                </TouchableOpacity>
                {showDates && (
                  <View style={{ marginTop: 8 }}>
                    {att.history.slice(0, 20).map((h, i) => (
                      <View key={`${h.date}-${i}`} style={styles.dateRow}>
                        <Text style={styles.dateTxt}>{h.date}</Text>
                        <Text style={[styles.dateStatus, { color: String(h.status).toLowerCase() === 'present' ? C.green : C.red }]}>
                          {h.status}
                        </Text>
                      </View>
                    ))}
                  </View>
                )}
              </>
            )}
          </View>

          {/* 3. Where does my child need help? */}
          <View style={styles.card}>
            <Text style={styles.secTitle}>{t.s3}</Text>
            <View style={styles.helpSplit}>
              <View style={[styles.helpBox, { backgroundColor: C.greenBg }]}>
                <Text style={[styles.helpLbl, { color: C.green }]}>{t.bestSubjects}</Text>
                <Text style={styles.helpVal}>
                  {(acad.strongest_subjects || []).map((s) => s.subject).join(', ') || '—'}
                </Text>
              </View>
              <View style={[styles.helpBox, { backgroundColor: C.amberBg }]}>
                <Text style={[styles.helpLbl, { color: C.amber }]}>{t.practiceSubjects}</Text>
                <Text style={styles.helpVal}>
                  {(acad.weakest_subjects || []).map((s) => s.subject).join(', ') || 'On Track'}
                </Text>
              </View>
            </View>

            {highlights.length > 0 && (
              <View style={{ marginTop: 10, gap: 6 }}>
                {highlights.map((h, i) => (
                  <Text key={i} style={styles.bulletTxt}>• {h.text}</Text>
                ))}
              </View>
            )}
          </View>

          {/* 4. What can I do to help? */}
          <View style={[styles.card, { borderColor: '#D8D1FA', backgroundColor: '#FAF9FF' }]}>
            <Text style={styles.secTitle}>{t.s4}</Text>
            <View style={{ marginTop: 8, gap: 6 }}>
              {recs.map((r, i) => (
                <Text key={i} style={styles.bulletTxt}>• {r}</Text>
              ))}
            </View>
            <TouchableOpacity
              onPress={() => onNavigate && onNavigate('chat')}
              style={styles.chatBtn}
              activeOpacity={0.85}
            >
              <Text style={styles.chatBtnTxt}>{t.talkTeacher}</Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: C.bg },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 14, backgroundColor: C.deep },
  backBtn: { flexDirection: 'row', alignItems: 'center', paddingVertical: 6, paddingHorizontal: 10, backgroundColor: 'rgba(255,255,255,0.14)', borderRadius: 10 },
  backArrow: { width: 8, height: 8, borderLeftWidth: 2, borderBottomWidth: 2, borderColor: '#FFF', transform: [{ rotate: '45deg' }], marginRight: 5 },
  backTxt: { color: '#FFF', fontSize: 13, fontWeight: '700' },
  headerTitle: { color: '#FFF', fontSize: 16.5, fontWeight: '800' },
  headerSub: { color: '#CBD5E1', fontSize: 12, marginTop: 1 },
  langBtn: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, backgroundColor: 'rgba(255,255,255,0.16)' },
  langTxt: { color: '#FFF', fontSize: 12, fontWeight: '800' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  loadingTxt: { marginTop: 10, fontSize: 13, color: C.muted },
  scrollContent: { padding: 16, paddingBottom: 36, gap: 14 },
  card: {
    backgroundColor: C.card, borderRadius: 16, padding: 16,
    borderWidth: 1, borderColor: C.border,
    ...Platform.select({ ios: { shadowColor: C.deep, shadowOpacity: 0.04, shadowRadius: 8, shadowOffset: { width: 0, height: 2 } }, android: { elevation: 1 } }),
  },
  secTitle: { fontSize: 15.5, fontWeight: '800', color: C.navy },
  filterRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
  filterCaption: { fontSize: 11.5, fontWeight: '700', color: C.muted },
  filterPillGroup: { flexDirection: 'row', backgroundColor: C.bg, borderRadius: 9, padding: 2, borderWidth: 1, borderColor: C.border },
  filterPill: { paddingHorizontal: 9, paddingVertical: 4, borderRadius: 7 },
  filterPillActive: { backgroundColor: C.primary },
  filterPillTxt: { fontSize: 11, fontWeight: '700', color: C.muted },
  filterPillTxtActive: { color: '#FFFFFF' },
  examChip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, backgroundColor: C.bg, borderWidth: 1, borderColor: C.border },
  examChipActive: { backgroundColor: C.primary, borderColor: C.primary },
  examChipTxt: { fontSize: 12, fontWeight: '700', color: C.navy },
  examChipTxtActive: { color: '#FFF' },
  overallBox: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    backgroundColor: C.bg, borderRadius: 12, padding: 12, marginBottom: 12,
  },
  overallVal: { fontSize: 22, fontWeight: '800', color: C.primary },
  overallSub: { fontSize: 12, color: C.muted, marginTop: 2 },
  deltaTag: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999 },
  deltaTagTxt: { fontSize: 11.5, fontWeight: '800' },
  tblHeader: { flexDirection: 'row', paddingBottom: 6, borderBottomWidth: 1, borderBottomColor: C.border },
  tblH: { fontSize: 11, fontWeight: '800', color: C.muted },
  tblRow: { flexDirection: 'row', paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: '#F1F3F9', alignItems: 'center' },
  tblCellBold: { fontSize: 13, fontWeight: '700', color: C.navy },
  tblCellMuted: { fontSize: 12.5, color: C.muted },
  emptyTxt: { fontSize: 12.5, color: C.muted, marginTop: 8 },
  attHeroRow: { flexDirection: 'row', alignItems: 'center', marginTop: 10 },
  attBigPct: { fontSize: 28, fontWeight: '800' },
  attCounts: { fontSize: 13, fontWeight: '700', color: C.navy },
  noteTxt: { fontSize: 11.5, color: C.muted, marginTop: 3 },
  monthRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 },
  monthPill: { backgroundColor: C.bg, borderWidth: 1, borderColor: C.border, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4 },
  monthPillTxt: { fontSize: 11.5, fontWeight: '600', color: C.navy },
  expandBtn: { marginTop: 10, paddingVertical: 6 },
  expandBtnTxt: { fontSize: 12.5, fontWeight: '800', color: C.primary },
  dateRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: '#F1F3F9' },
  dateTxt: { fontSize: 12.5, color: C.navy },
  dateStatus: { fontSize: 12.5, fontWeight: '700' },
  helpSplit: { flexDirection: 'row', gap: 10, marginTop: 10 },
  helpBox: { flex: 1, borderRadius: 12, padding: 10 },
  helpLbl: { fontSize: 11, fontWeight: '800' },
  helpVal: { fontSize: 13, fontWeight: '700', color: C.navy, marginTop: 3 },
  bulletTxt: { fontSize: 13, color: C.navy, lineHeight: 19 },
  chatBtn: { marginTop: 14, backgroundColor: C.primary, borderRadius: 12, paddingVertical: 12, alignItems: 'center' },
  chatBtnTxt: { color: '#FFF', fontSize: 13.5, fontWeight: '800' },
});
