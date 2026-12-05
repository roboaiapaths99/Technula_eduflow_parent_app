import React, { useState, useEffect, useRef } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, Animated, Platform
} from 'react-native';
import { parentApi, formatUserError } from '../api';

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
  lavender: '#EEEBFC',
  border: '#E5E7F0',
};

import SmoothAreaChart from './SmoothAreaChart';

function AdaptiveExamGraph({ points = [] }) {
  const [selectedIdx, setSelectedIdx] = useState(points.length > 0 ? points.length - 1 : 0);
  const [chartWidth, setChartWidth] = useState(0);

  if (!points || points.length === 0) {
    return (
      <View style={styles.emptyGraph}>
        <Text style={styles.emptyGraphTxt}>No published test scores yet</Text>
      </View>
    );
  }

  const values = points.map((p) => Number(p.value) || 0);
  const rawMin = Math.min(...values);
  const rawMax = Math.max(...values);
  // Adaptive vertical scale with 10% padding so changes are readable without exaggerating
  const yMin = Math.max(0, Math.floor((rawMin - 10) / 5) * 5);
  const yMax = Math.min(100, Math.ceil((rawMax + 10) / 5) * 5);
  const span = Math.max(15, yMax - yMin);

  const height = 88;
  const padL = 34;
  const padR = 18;
  const padT = 18;
  const padB = 14;
  const usableW = Math.max(40, chartWidth - padL - padR);
  const usableH = height - padT - padB;

  const coords = points.map((pt, idx) => {
    const x = points.length === 1 ? padL + usableW / 2 : padL + (idx / (points.length - 1)) * usableW;
    const val = Number(pt.value) || 0;
    const norm = (val - yMin) / span;
    const y = padT + (1 - Math.max(0, Math.min(1, norm))) * usableH;
    return { x, y, val, label: pt.label, obtained: pt.obtained, max_marks: pt.max_marks, date: pt.date };
  });

  const activePt = coords[Math.min(selectedIdx, coords.length - 1)];

  return (
    <View style={styles.graphWrap}>
      {activePt && (
        <View style={styles.graphTopBar}>
          <Text style={styles.graphTapTitle} numberOfLines={1}>
            {activePt.label}{activePt.date ? ` (${activePt.date})` : ''}
          </Text>
          <Text style={styles.graphTapScore}>
            {activePt.obtained != null ? `${activePt.obtained}/${activePt.max_marks} (${activePt.val}%)` : `${activePt.val}%`}
          </Text>
        </View>
      )}

      <View style={{ height, position: 'relative' }} onLayout={(e) => setChartWidth(e.nativeEvent.layout.width)}>
        {/* Clear Y-axis scale labels */}
        <Text style={[styles.yLbl, { top: padT - 6 }]}>{yMax}%</Text>
        <Text style={[styles.yLbl, { top: padT + usableH - 6 }]}>{yMin}%</Text>

        <View style={{ position: 'absolute', left: padL, right: padR, top: padT, height: 1, backgroundColor: '#ECEFF6' }} />
        <View style={{ position: 'absolute', left: padL, right: padR, top: padT + usableH, height: 1, backgroundColor: '#ECEFF6' }} />

        {/* Colored segments: green for improvement, red for decline, neutral for unchanged */}
        {chartWidth > 0 && coords.slice(0, -1).map((p1, idx) => {
          const p2 = coords[idx + 1];
          const dx = p2.x - p1.x;
          const dy = p2.y - p1.y;
          const len = Math.sqrt(dx * dx + dy * dy);
          const angle = Math.atan2(dy, dx) * (180 / Math.PI);
          const midX = (p1.x + p2.x) / 2;
          const midY = (p1.y + p2.y) / 2;
          const segColor = p2.val > p1.val ? C.green : (p2.val < p1.val ? C.red : C.muted);
          return (
            <View
              key={`seg-${idx}`}
              style={{
                position: 'absolute', left: midX - len / 2, top: midY - 1.5,
                width: len, height: 3, backgroundColor: segColor, borderRadius: 2,
                transform: [{ rotate: `${angle}deg` }],
              }}
            />
          );
        })}

        {/* Data points + percentage labels */}
        {chartWidth > 0 && coords.map((pt, idx) => {
          const isSel = idx === Math.min(selectedIdx, coords.length - 1);
          const prev = idx > 0 ? coords[idx - 1] : null;
          const dotColor = !prev ? C.primary : (pt.val > prev.val ? C.green : (pt.val < prev.val ? C.red : C.muted));
          return (
            <React.Fragment key={`pt-${idx}`}>
              <Text style={[styles.ptPctLbl, { left: pt.x - 18, top: Math.max(0, pt.y - 16), color: dotColor }]}>
                {pt.val}%
              </Text>
              <TouchableOpacity
                onPress={() => setSelectedIdx(idx)}
                hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                style={{
                  position: 'absolute', left: pt.x - (isSel ? 6 : 5), top: pt.y - (isSel ? 6 : 5),
                  width: isSel ? 12 : 10, height: isSel ? 12 : 10, borderRadius: 99,
                  backgroundColor: isSel ? dotColor : '#FFF', borderWidth: 2.5, borderColor: dotColor,
                }}
              />
            </React.Fragment>
          );
        })}
      </View>

      {/* Exam labels */}
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingLeft: padL - 6, paddingRight: padR - 6 }}>
        {coords.map((pt, idx) => (
          <TouchableOpacity key={`xl-${idx}`} onPress={() => setSelectedIdx(idx)} style={{ flex: 1, alignItems: 'center' }}>
            <Text style={[styles.xLbl, idx === selectedIdx && { color: C.primary, fontWeight: '800' }]} numberOfLines={1}>
              {pt.label}
            </Text>
          </TouchableOpacity>
        ))}
      </View>
    </View>
  );
}

export default function StudentProgressSection({ studentId, refreshTrigger = 0, onOpenFullProgress }) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [progress, setProgress] = useState(null);
  const [examScope, setExamScope] = useState('recent2');
  const fadeAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    setProgress(null);
    setError(null);
    if (!studentId) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    parentApi
      .getStudentProgressAnalytics(studentId)
      .then((res) => {
        if (!cancelled) {
          setProgress(res);
          fadeAnim.setValue(0);
          Animated.timing(fadeAnim, { toValue: 1, duration: 240, useNativeDriver: true }).start();
        }
      })
      .catch((err) => { if (!cancelled) setError(formatUserError(err, 'Unable to load progress.')); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [studentId, refreshTrigger]);

  if (!studentId) return null;

  if (loading && !progress) {
    return (
      <View style={styles.card}>
        <View style={[styles.skel, { width: '50%', height: 16 }]} />
        <View style={[styles.skel, { width: '100%', height: 90, marginTop: 12 }]} />
      </View>
    );
  }

  if (error && !progress) {
    return (
      <View style={[styles.card, { borderColor: '#FECACA', backgroundColor: '#FEF2F2' }]}>
        <Text style={{ fontSize: 12.5, fontWeight: '700', color: C.red }}>{error}</Text>
      </View>
    );
  }

  if (!progress) return null;

  const acad = progress.academic || {};
  const att = progress.attendance || {};
  const ai = progress.ai_insights || {};
  const strongest = (acad.strongest_subjects || [])[0];
  const attentionSubj = (acad.weakest_subjects || [])[0];
  const shortRec = (ai.recommendations || [])[0] || 'Keep up regular daily revision.';
  const allExamPoints = acad.line_graph || [];
  const visibleExamPoints = examScope === 'all' ? allExamPoints : allExamPoints.slice(-2);

  return (
    <Animated.View style={[styles.card, { opacity: fadeAnim }]}>
      {/* Compact Header */}
      <View style={styles.headerRow}>
        <View>
          <Text style={styles.title}>Student Progress</Text>
          <Text style={styles.sub}>Session {progress.academic_year}</Text>
        </View>
        {acad.latest_percentage != null && (
          <View style={styles.scoreBadge}>
            <Text style={styles.scoreVal}>{acad.latest_percentage}%</Text>
            {acad.latest_grade && <Text style={styles.scoreGrade}>Grade {acad.latest_grade}</Text>}
          </View>
        )}
      </View>

      {/* Exam Scope Filter */}
      {allExamPoints.length >= 2 && (
        <View style={styles.filterRow}>
          <Text style={styles.filterCaption}>
            {examScope === 'all' ? `All ${allExamPoints.length} Exams` : 'Last 2 Exams'}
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
                All Exams ({allExamPoints.length})
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

      {/* Adaptive Exam Graph */}
      <SmoothAreaChart
        points={visibleExamPoints}
        showPointLabels={examScope !== 'all'}
        showXAxisLabels={examScope !== 'all'}
      />

      {/* Attendance Summary Row */}
      <View style={styles.attStrip}>
        <Text style={styles.attPct}>
          {att.latest_percentage != null ? `${att.latest_percentage}%` : '--'}
        </Text>
        <Text style={styles.attTxt} numberOfLines={2}>
          Attendance • Present {att.present_days || 0} of {att.working_days || 0} recorded days
        </Text>
      </View>

      {/* Strongest & Needs Attention Subjects */}
      <View style={styles.subjGrid}>
        <View style={[styles.subjBox, { backgroundColor: C.greenBg }]}>
          <Text style={[styles.subjLbl, { color: C.green }]}>STRONGEST SUBJECT</Text>
          <Text style={styles.subjName}>{strongest ? strongest.subject : '—'}</Text>
          {strongest && strongest.latest_obtained != null && (
            <Text style={styles.subjMarks}>{strongest.latest_obtained}/{strongest.latest_max_marks}</Text>
          )}
        </View>
        <View style={[styles.subjBox, { backgroundColor: C.amberBg }]}>
          <Text style={[styles.subjLbl, { color: C.amber }]}>NEEDS HELP</Text>
          <Text style={styles.subjName}>{attentionSubj ? attentionSubj.subject : 'On Track'}</Text>
          {attentionSubj && attentionSubj.latest_obtained != null && (
            <Text style={styles.subjMarks}>{attentionSubj.latest_obtained}/{attentionSubj.latest_max_marks}</Text>
          )}
        </View>
      </View>

      {/* One Short Recommendation */}
      <View style={styles.recBox}>
        <Text style={styles.recTxt}>{shortRec}</Text>
      </View>

      {/* View Full Progress Button */}
      <TouchableOpacity style={styles.ctaBtn} onPress={onOpenFullProgress} activeOpacity={0.85}>
        <Text style={styles.ctaTxt}>View Full Progress</Text>
        <View style={styles.ctaArrow} />
      </TouchableOpacity>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: C.card, borderRadius: 16, padding: 14, marginBottom: 14,
    borderWidth: 1, borderColor: C.border,
    ...Platform.select({ ios: { shadowColor: C.deep, shadowOpacity: 0.04, shadowRadius: 8, shadowOffset: { width: 0, height: 2 } }, android: { elevation: 1 } }),
  },
  skel: { backgroundColor: '#ECEEF6', borderRadius: 8 },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  filterRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
  filterCaption: { fontSize: 11.5, fontWeight: '700', color: C.muted },
  filterPillGroup: { flexDirection: 'row', backgroundColor: C.bg, borderRadius: 9, padding: 2, borderWidth: 1, borderColor: C.border },
  filterPill: { paddingHorizontal: 9, paddingVertical: 4, borderRadius: 7 },
  filterPillActive: { backgroundColor: C.primary },
  filterPillTxt: { fontSize: 11, fontWeight: '700', color: C.muted },
  filterPillTxtActive: { color: '#FFFFFF' },
  title: { fontSize: 15.5, fontWeight: '800', color: C.navy },
  sub: { fontSize: 11.5, color: C.muted, marginTop: 1 },
  scoreBadge: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: C.lavender, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 10 },
  scoreVal: { fontSize: 15, fontWeight: '800', color: C.primary },
  scoreGrade: { fontSize: 11, fontWeight: '700', color: C.deep },
  graphWrap: { backgroundColor: C.bg, borderRadius: 12, padding: 10, borderWidth: 1, borderColor: C.border },
  graphTopBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 2 },
  graphTapTitle: { fontSize: 11, fontWeight: '600', color: C.muted, flex: 1 },
  graphTapScore: { fontSize: 11.5, fontWeight: '800', color: C.primary },
  yLbl: { position: 'absolute', left: 2, fontSize: 9.5, color: C.muted, fontWeight: '600' },
  ptPctLbl: { position: 'absolute', width: 36, textAlign: 'center', fontSize: 10, fontWeight: '800' },
  xLbl: { fontSize: 10, color: C.muted, marginTop: 2 },
  emptyGraph: { height: 52, alignItems: 'center', justifyContent: 'center', backgroundColor: C.bg, borderRadius: 10 },
  emptyGraphTxt: { fontSize: 12, color: C.muted },
  attStrip: {
    flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 10,
    backgroundColor: C.bg, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8,
  },
  attPct: { fontSize: 16, fontWeight: '800', color: C.green },
  attTxt: { flex: 1, fontSize: 12, fontWeight: '600', color: C.navy },
  subjGrid: { flexDirection: 'row', gap: 8, marginTop: 10 },
  subjBox: { flex: 1, borderRadius: 10, padding: 10 },
  subjLbl: { fontSize: 9.5, fontWeight: '800', letterSpacing: 0.4 },
  subjName: { fontSize: 12.5, fontWeight: '700', color: C.navy, marginTop: 3 },
  subjMarks: { fontSize: 12, fontWeight: '800', color: C.deep, marginTop: 2 },
  recBox: { marginTop: 10, backgroundColor: C.lavender, borderRadius: 10, padding: 10 },
  recTxt: { fontSize: 12.5, color: C.deep, fontWeight: '600', lineHeight: 17 },
  ctaBtn: {
    marginTop: 10, backgroundColor: C.primary, borderRadius: 10, paddingVertical: 11,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
  },
  ctaTxt: { color: '#FFF', fontSize: 13.5, fontWeight: '800' },
  ctaArrow: { width: 7, height: 7, borderTopWidth: 2, borderRightWidth: 2, borderColor: '#FFF', transform: [{ rotate: '45deg' }] },
});
