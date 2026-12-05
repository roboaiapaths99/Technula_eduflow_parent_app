import React, { useState, useMemo } from 'react';
import {
  View, Text, StyleSheet, Modal, TouchableOpacity, ScrollView, Platform
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

const COLORS = {
  primary: '#6550D9',
  deep: '#25234F',
  bg: '#F7F8FC',
  card: '#FFFFFF',
  text: '#14243D',
  muted: '#64748B',
  emerald: '#059669',
  amber: '#B45309',
  red: '#C24141',
  lavender: '#EEEBFC',
  border: '#E5E7F0',
};

export function CircularRing({ percentage = 0, size = 76, stroke = 7, color = COLORS.primary }) {
  const pct = Math.max(0, Math.min(100, Number(percentage) || 0));
  const half = size / 2;
  const rightDeg = pct > 50 ? 180 : (pct / 50) * 180;
  const leftDeg = pct > 50 ? ((pct - 50) / 50) * 180 : 0;

  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <View style={{
        position: 'absolute', width: size, height: size, borderRadius: half,
        borderWidth: stroke, borderColor: '#E8EAF3',
      }} />
      {/* Right half */}
      <View style={{ position: 'absolute', right: 0, width: half, height: size, overflow: 'hidden' }}>
        <View style={{
          width: size, height: size, borderRadius: half, borderWidth: stroke,
          borderColor: 'transparent', borderTopColor: color, borderRightColor: color,
          position: 'absolute', right: 0,
          transform: [{ rotate: `${-135 + rightDeg}deg` }],
        }} />
      </View>
      {/* Left half */}
      {pct > 50 && (
        <View style={{ position: 'absolute', left: 0, width: half, height: size, overflow: 'hidden' }}>
          <View style={{
            width: size, height: size, borderRadius: half, borderWidth: stroke,
            borderColor: 'transparent', borderBottomColor: color, borderLeftColor: color,
            position: 'absolute', left: 0,
            transform: [{ rotate: `${-135 + leftDeg}deg` }],
          }} />
        </View>
      )}
      <Text style={{ fontSize: size * 0.22, fontWeight: '800', color: COLORS.text }}>
        {percentage != null ? `${Math.round(pct)}%` : '--'}
      </Text>
    </View>
  );
}

export default function DetailedProgressModal({ visible, progress, onClose }) {
  const [activeTab, setActiveTab] = useState('academic'); // 'academic' | 'attendance' | 'ai'
  const [selectedExamId, setSelectedExamId] = useState(null);
  const [selectedMonth, setSelectedMonth] = useState('ALL');

  const acad = progress?.academic || {};
  const att = progress?.attendance || {};
  const ai = progress?.ai_insights || {};
  const exams = acad.exam_history || [];
  const activeExam = exams.find((e) => e.exam_id === selectedExamId) || exams[exams.length - 1] || null;
  const subjects = acad.subject_comparison || [];
  const months = att.monthly_trend || [];
  const historyRows = useMemo(() => {
    const all = att.history || [];
    if (selectedMonth === 'ALL') return all;
    return all.filter((h) => String(h.date || '').startsWith(selectedMonth));
  }, [att.history, selectedMonth]);

  if (!progress) return null;

  const attColor = att.low_attendance_flag ? COLORS.red : COLORS.emerald;

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="fullScreen" onRequestClose={onClose}>
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        {/* Fixed Header */}
        <View style={styles.header}>
          <TouchableOpacity onPress={onClose} style={styles.backBtn} activeOpacity={0.75}>
            <View style={styles.backArrow} />
            <Text style={styles.backTxt}>Back</Text>
          </TouchableOpacity>
          <View style={{ flex: 1, marginLeft: 10 }}>
            <Text style={styles.headerTitle} numberOfLines={1}>
              {progress.student?.name || 'Student Progress'}
            </Text>
            <Text style={styles.headerSub} numberOfLines={1}>
              Class {progress.student?.grade}-{progress.student?.section} • Session {progress.academic_year}
            </Text>
          </View>
        </View>

        {/* 3 Segmented Tabs */}
        <View style={styles.segmentWrap}>
          {[
            { id: 'academic', label: 'Academic' },
            { id: 'attendance', label: 'Attendance' },
            { id: 'ai', label: 'AI Insights' },
          ].map((t) => {
            const active = activeTab === t.id;
            return (
              <TouchableOpacity
                key={t.id}
                onPress={() => setActiveTab(t.id)}
                style={[styles.segBtn, active && styles.segBtnActive]}
                activeOpacity={0.8}
              >
                <Text style={[styles.segTxt, active && styles.segTxtActive]}>{t.label}</Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Scrollable Content */}
        <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
          {activeTab === 'academic' && (
            <View style={{ gap: 14 }}>
              {/* Examination Selector */}
              {exams.length > 0 && (
                <View>
                  <Text style={styles.sectionLabel}>SELECT EXAMINATION</Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingVertical: 4 }}>
                    {exams.map((ex) => {
                      const isSel = activeExam && ex.exam_id === activeExam.exam_id;
                      return (
                        <TouchableOpacity
                          key={ex.exam_id}
                          onPress={() => setSelectedExamId(ex.exam_id)}
                          style={[styles.pillChip, isSel && styles.pillChipActive]}
                          activeOpacity={0.8}
                        >
                          <Text style={[styles.pillTxt, isSel && styles.pillTxtActive]}>
                            {ex.exam_name} {ex.percentage != null ? `(${ex.percentage}%)` : ''}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>
                </View>
              )}

              {/* Selected Exam Scorecard */}
              {activeExam ? (
                <View style={styles.card}>
                  <View style={styles.rowBetween}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.cardTitle}>{activeExam.exam_name}</Text>
                      <Text style={styles.cardSub}>{activeExam.term} • {activeExam.date}</Text>
                    </View>
                    <View style={styles.gradeBadge}>
                      <Text style={styles.gradeBadgeTxt}>Grade {activeExam.grade}</Text>
                    </View>
                  </View>
                  <View style={styles.scoreSummaryRow}>
                    <View>
                      <Text style={styles.bigPct}>{activeExam.percentage != null ? `${activeExam.percentage}%` : '--'}</Text>
                      <Text style={styles.cardSub}>Normalized Score</Text>
                    </View>
                    <View style={{ alignItems: 'flex-end' }}>
                      <Text style={styles.marksFrac}>
                        {activeExam.obtained != null ? `${activeExam.obtained} / ${activeExam.max_marks}` : 'Pending'}
                      </Text>
                      <Text style={[styles.cardSub, { color: activeExam.result === 'PASS' ? COLORS.emerald : COLORS.amber }]}>
                        {activeExam.result === 'PASS' ? 'Passed' : activeExam.result}
                      </Text>
                    </View>
                  </View>

                  {/* Subject Marks in Selected Exam */}
                  {(activeExam.subjects || []).map((sb) => (
                    <View key={sb.subject_id} style={styles.subjectRow}>
                      <View style={styles.rowBetween}>
                        <Text style={styles.subjName}>{sb.subject}</Text>
                        <Text style={styles.subjMarks}>
                          {sb.obtained != null ? `${sb.obtained}/${sb.max_marks} (${sb.percentage}%)` : sb.entry_status}
                        </Text>
                      </View>
                      <View style={styles.progressTrack}>
                        <View style={[
                          styles.progressFill,
                          {
                            width: `${Math.max(0, Math.min(100, sb.percentage || 0))}%`,
                            backgroundColor: (sb.percentage || 0) >= 60 ? COLORS.primary : ((sb.percentage || 0) >= 40 ? COLORS.amber : COLORS.red),
                          },
                        ]} />
                      </View>
                    </View>
                  ))}
                </View>
              ) : (
                <View style={styles.card}>
                  <Text style={styles.emptyTxt}>No published examinations available for this session.</Text>
                </View>
              )}

              {/* Subject-wise Comparison Across Examinations */}
              {subjects.length > 0 && (
                <View style={styles.card}>
                  <Text style={styles.cardTitle}>Subject-wise Comparison</Text>
                  <Text style={styles.cardSub}>
                    Compares previous vs. latest score with student historical average across published exams
                  </Text>
                  <View style={{ marginTop: 12, gap: 12 }}>
                    {subjects.map((sb) => {
                      const d = sb.delta;
                      const dColor = d == null ? COLORS.muted : (d > 0 ? COLORS.emerald : (d < 0 ? COLORS.red : COLORS.muted));
                      return (
                        <View key={sb.subject_id} style={styles.compItem}>
                          <View style={styles.rowBetween}>
                            <Text style={styles.subjName}>{sb.subject}</Text>
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                              {d != null && (
                                <Text style={[styles.deltaBadge, { color: dColor }]}>
                                  {d > 0 ? `+${d.toFixed(1)} pp` : `${d.toFixed(1)} pp`}
                                </Text>
                              )}
                              <Text style={styles.subjPct}>{sb.latest_percentage}%</Text>
                            </View>
                          </View>
                          <View style={styles.progressTrack}>
                            <View style={[styles.progressFill, { width: `${Math.min(100, sb.latest_percentage)}%`, backgroundColor: COLORS.primary }]} />
                          </View>
                          <Text style={styles.compMeta}>
                            Previous: {sb.previous_percentage != null ? `${sb.previous_percentage}%` : '—'} • Student Historical Avg: {sb.average_percentage}%
                          </Text>
                        </View>
                      );
                    })}
                  </View>
                </View>
              )}
            </View>
          )}

          {activeTab === 'attendance' && (
            <View style={{ gap: 14 }}>
              <View style={styles.card}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
                  <CircularRing percentage={att.latest_percentage || 0} size={82} stroke={8} color={attColor} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.cardTitle}>Attendance Overview</Text>
                    <Text style={styles.cardSub}>Period: {att.period_label}</Text>
                    <Text style={[styles.cardSub, { marginTop: 4, color: COLORS.text, fontWeight: '600' }]}>
                      {att.present_days || 0} Present • {att.absent_days || 0} Absent • {att.leave_days || 0} Leave
                    </Text>
                    <Text style={styles.cardSub}>
                      Based on {att.recorded_working_days ?? att.working_days ?? 0} recorded attendance days
                    </Text>
                  </View>
                </View>
              </View>

              {/* Month Filter Pills */}
              {months.length > 0 && (
                <View>
                  <Text style={styles.sectionLabel}>FILTER BY MONTH</Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingVertical: 4 }}>
                    <TouchableOpacity
                      onPress={() => setSelectedMonth('ALL')}
                      style={[styles.pillChip, selectedMonth === 'ALL' && styles.pillChipActive]}
                    >
                      <Text style={[styles.pillTxt, selectedMonth === 'ALL' && styles.pillTxtActive]}>All Months</Text>
                    </TouchableOpacity>
                    {months.map((m) => (
                      <TouchableOpacity
                        key={m.month}
                        onPress={() => setSelectedMonth(m.month)}
                        style={[styles.pillChip, selectedMonth === m.month && styles.pillChipActive]}
                      >
                        <Text style={[styles.pillTxt, selectedMonth === m.month && styles.pillTxtActive]}>
                          {m.label} ({m.percentage}%)
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </ScrollView>
                </View>
              )}

              {/* Monthly Trend Bars */}
              {months.length > 0 && (
                <View style={styles.card}>
                  <Text style={styles.cardTitle}>Monthly Attendance Trend</Text>
                  <View style={{ marginTop: 10, gap: 10 }}>
                    {months.map((m) => (
                      <View key={m.month}>
                        <View style={styles.rowBetween}>
                          <Text style={styles.subjName}>{m.label}</Text>
                          <Text style={[styles.subjPct, { color: m.percentage < 75 ? COLORS.red : COLORS.emerald }]}>
                            {m.percentage}% ({m.present}/{m.working_days} days)
                          </Text>
                        </View>
                        <View style={styles.progressTrack}>
                          <View style={[styles.progressFill, { width: `${Math.min(100, m.percentage)}%`, backgroundColor: m.percentage < 75 ? COLORS.red : COLORS.emerald }]} />
                        </View>
                      </View>
                    ))}
                  </View>
                </View>
              )}

              {/* Date-wise Attendance Log */}
              <View style={styles.card}>
                <Text style={styles.cardTitle}>Date-wise Attendance History</Text>
                {historyRows.length === 0 ? (
                  <Text style={[styles.emptyTxt, { marginTop: 8 }]}>No attendance records for selected month.</Text>
                ) : (
                  <View style={{ marginTop: 8 }}>
                    {historyRows.slice(0, 30).map((h, idx) => {
                      const isPres = String(h.status).toLowerCase() === 'present';
                      const isAbs = String(h.status).toLowerCase() === 'absent';
                      return (
                        <View key={`${h.date}-${idx}`} style={styles.histRow}>
                          <Text style={styles.histDate}>{h.date}</Text>
                          <View style={[styles.statusPill, { backgroundColor: isPres ? '#ECFDF5' : (isAbs ? '#FEF2F2' : '#FFFBEB') }]}>
                            <Text style={[styles.statusPillTxt, { color: isPres ? COLORS.emerald : (isAbs ? COLORS.red : COLORS.amber) }]}>
                              {h.status}
                            </Text>
                          </View>
                        </View>
                      );
                    })}
                  </View>
                )}
              </View>
            </View>
          )}

          {activeTab === 'ai' && (
            <View style={{ gap: 12 }}>
              <View style={[styles.card, { backgroundColor: COLORS.lavender, borderColor: '#D6CEFA' }]}>
                <Text style={[styles.cardTitle, { color: COLORS.deep }]}>Progress Summary</Text>
                <Text style={styles.insightBody}>{ai.summary || 'Insights will update as results are published.'}</Text>
              </View>

              <View style={styles.card}>
                <Text style={[styles.cardTitle, { color: COLORS.emerald }]}>What Is Going Well</Text>
                {(ai.what_is_going_well || []).length > 0 ? (
                  ai.what_is_going_well.map((txt, i) => (
                    <Text key={i} style={styles.bulletTxt}>• {txt}</Text>
                  ))
                ) : (
                  <Text style={styles.emptyTxt}>Consistent effort noted across enrolled subjects.</Text>
                )}
              </View>

              <View style={styles.card}>
                <Text style={[styles.cardTitle, { color: COLORS.amber }]}>Areas Requiring Improvement</Text>
                {(ai.areas_for_improvement || []).length > 0 ? (
                  ai.areas_for_improvement.map((txt, i) => (
                    <Text key={i} style={styles.bulletTxt}>• {txt}</Text>
                  ))
                ) : (
                  <Text style={styles.emptyTxt}>No critical decline areas flagged at this time.</Text>
                )}
              </View>

              <View style={styles.card}>
                <Text style={[styles.cardTitle, { color: COLORS.primary }]}>Practical Parent Recommendations</Text>
                {(ai.recommendations || []).map((rec, i) => (
                  <Text key={i} style={styles.bulletTxt}>• {rec}</Text>
                ))}
              </View>

              <View style={styles.card}>
                <Text style={[styles.cardTitle, { color: COLORS.deep }]}>Suggested Next Learning Steps</Text>
                {(ai.next_learning_steps || []).map((step, i) => (
                  <Text key={i} style={styles.bulletTxt}>{i + 1}. {step}</Text>
                ))}
              </View>
            </View>
          )}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.bg },
  header: {
    flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 14,
    backgroundColor: COLORS.deep,
  },
  backBtn: {
    flexDirection: 'row', alignItems: 'center', paddingVertical: 6, paddingHorizontal: 10,
    backgroundColor: 'rgba(255,255,255,0.14)', borderRadius: 10,
  },
  backArrow: {
    width: 8, height: 8, borderLeftWidth: 2, borderBottomWidth: 2, borderColor: '#FFFFFF',
    transform: [{ rotate: '45deg' }], marginRight: 5,
  },
  backTxt: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  headerTitle: { color: '#FFFFFF', fontSize: 16.5, fontWeight: '800' },
  headerSub: { color: '#CBD5E1', fontSize: 12, marginTop: 1 },
  segmentWrap: {
    flexDirection: 'row', marginHorizontal: 16, marginTop: 12, marginBottom: 4,
    backgroundColor: '#E9ECF5', borderRadius: 12, padding: 4,
  },
  segBtn: { flex: 1, paddingVertical: 9, borderRadius: 9, alignItems: 'center' },
  segBtnActive: {
    backgroundColor: COLORS.card,
    ...Platform.select({ ios: { shadowColor: '#000', shadowOpacity: 0.08, shadowRadius: 4, shadowOffset: { width: 0, height: 1 } }, android: { elevation: 2 } }),
  },
  segTxt: { fontSize: 13, fontWeight: '700', color: COLORS.muted },
  segTxtActive: { color: COLORS.primary },
  scroll: { flex: 1 },
  scrollContent: { padding: 16, paddingBottom: 36 },
  sectionLabel: { fontSize: 11, fontWeight: '800', color: COLORS.muted, letterSpacing: 0.6, marginBottom: 4 },
  pillChip: {
    paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999,
    backgroundColor: COLORS.card, borderWidth: 1, borderColor: COLORS.border,
  },
  pillChipActive: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
  pillTxt: { fontSize: 12, fontWeight: '700', color: COLORS.text },
  pillTxtActive: { color: '#FFFFFF' },
  card: {
    backgroundColor: COLORS.card, borderRadius: 16, padding: 16,
    borderWidth: 1, borderColor: COLORS.border,
  },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  cardTitle: { fontSize: 15, fontWeight: '800', color: COLORS.text },
  cardSub: { fontSize: 12, color: COLORS.muted, marginTop: 2 },
  gradeBadge: { backgroundColor: COLORS.lavender, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  gradeBadgeTxt: { fontSize: 12, fontWeight: '800', color: COLORS.primary },
  scoreSummaryRow: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end',
    marginTop: 12, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: COLORS.border,
  },
  bigPct: { fontSize: 28, fontWeight: '800', color: COLORS.primary },
  marksFrac: { fontSize: 16, fontWeight: '800', color: COLORS.text },
  subjectRow: { marginTop: 12 },
  subjName: { fontSize: 13, fontWeight: '700', color: COLORS.text },
  subjMarks: { fontSize: 12, fontWeight: '600', color: COLORS.muted },
  subjPct: { fontSize: 13.5, fontWeight: '800', color: COLORS.primary },
  progressTrack: { height: 7, backgroundColor: '#EEF0F7', borderRadius: 999, marginTop: 6, overflow: 'hidden' },
  progressFill: { height: '100%', borderRadius: 999 },
  compItem: { paddingBottom: 10, borderBottomWidth: 1, borderBottomColor: '#F1F3F9' },
  deltaBadge: { fontSize: 11.5, fontWeight: '800' },
  compMeta: { fontSize: 11.5, color: COLORS.muted, marginTop: 5 },
  histRow: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: '#F1F3F9',
  },
  histDate: { fontSize: 13, fontWeight: '600', color: COLORS.text },
  statusPill: { paddingHorizontal: 10, paddingVertical: 3, borderRadius: 999 },
  statusPillTxt: { fontSize: 11.5, fontWeight: '700' },
  insightBody: { fontSize: 13.5, color: COLORS.text, lineHeight: 20, marginTop: 6 },
  bulletTxt: { fontSize: 13, color: COLORS.text, lineHeight: 20, marginTop: 6 },
  emptyTxt: { fontSize: 12.5, color: COLORS.muted },
});
