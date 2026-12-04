import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';

const INDIGO = '#6550D9';
const INK = '#14243D';
const SLATE = '#64748B';
const BORDER = '#E8EAF3';
const SOFT_INDIGO = '#EEEBFC';

/**
 * Fritsch-Carlson monotone cubic Hermite interpolation.
 * Guarantees no artificial peaks/overshoot between data points.
 */
function buildMonotoneEvaluator(xs, ys) {
  const n = xs.length;
  if (n === 0) return () => 0;
  if (n === 1) return () => ys[0];
  if (n === 2) {
    // Smooth monotone S-curve (Hermite with zero endpoint tangents or gentle slope)
    // Actually, for 2 points, a gentle monotone cubic or linear-like S-curve is clean;
    // Fritsch-Carlson with endpoint tangents = secant gives a straight line,
    // while a slight ease-in-out Hermite keeps it strictly monotone within [y0, y1].
    const x0 = xs[0];
    const x1 = xs[1];
    const y0 = ys[0];
    const y1 = ys[1];
    const dx = x1 - x0 || 1;
    const m = ((y1 - y0) / dx) * 0.55;
    return (x) => {
      const t = Math.max(0, Math.min(1, (x - x0) / dx));
      const t2 = t * t;
      const t3 = t2 * t;
      const h00 = 2 * t3 - 3 * t2 + 1;
      const h10 = t3 - 2 * t2 + t;
      const h01 = -2 * t3 + 3 * t2;
      const h11 = t3 - t2;
      return h00 * y0 + h10 * dx * m + h01 * y1 + h11 * dx * m;
    };
  }

  const dxs = [];
  const dys = [];
  const ms = [];
  for (let i = 0; i < n - 1; i++) {
    const dx = xs[i + 1] - xs[i] || 1;
    const dy = ys[i + 1] - ys[i];
    dxs.push(dx);
    dys.push(dy);
    ms.push(dy / dx);
  }

  // Initial tangents
  const c1s = [ms[0]];
  for (let i = 0; i < dxs.length - 1; i++) {
    const m = ms[i];
    const mNext = ms[i + 1];
    if (m * mNext <= 0) {
      c1s.push(0);
    } else {
      const dx = dxs[i];
      const dxNext = dxs[i + 1];
      const common = dx + dxNext;
      c1s.push((3 * common) / ((common + dxNext) / m + (common + dx) / mNext));
    }
  }
  c1s.push(ms[ms.length - 1]);

  // Clamp tangents to preserve strict monotonicity
  for (let i = 0; i < ms.length; i++) {
    if (ms[i] === 0) {
      c1s[i] = 0;
      c1s[i + 1] = 0;
    } else {
      const a = c1s[i] / ms[i];
      const b = c1s[i + 1] / ms[i];
      const s = a * a + b * b;
      if (s > 9) {
        const tau = 3 / Math.sqrt(s);
        c1s[i] = tau * a * ms[i];
        c1s[i + 1] = tau * b * ms[i];
      }
    }
  }

  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);

  return (x) => {
    if (x <= xs[0]) return ys[0];
    if (x >= xs[n - 1]) return ys[n - 1];
    let idx = 0;
    for (let i = 0; i < n - 1; i++) {
      if (x >= xs[i] && x <= xs[i + 1]) {
        idx = i;
        break;
      }
    }
    const h = xs[idx + 1] - xs[idx] || 1;
    const t = (x - xs[idx]) / h;
    const t2 = t * t;
    const t3 = t2 * t;
    const h00 = 2 * t3 - 3 * t2 + 1;
    const h10 = t3 - 2 * t2 + t;
    const h01 = -2 * t3 + 3 * t2;
    const h11 = t3 - t2;
    const val =
      h00 * ys[idx] +
      h10 * h * c1s[idx] +
      h01 * ys[idx + 1] +
      h11 * h * c1s[idx + 1];
    return Math.max(minY, Math.min(maxY, val));
  };
}

function computeAdaptiveBounds(values) {
  if (!values.length) return { yMin: 0, yMax: 100, ticks: [100, 50, 0] };
  const rawMin = Math.min(...values);
  const rawMax = Math.max(...values);
  const span = rawMax - rawMin;

  let yMin;
  let yMax;
  if (span < 4) {
    const center = (rawMin + rawMax) / 2;
    yMin = Math.max(0, Math.floor((center - 10) / 5) * 5);
    yMax = Math.min(100, Math.ceil((center + 10) / 5) * 5);
  } else {
    const pad = Math.max(5, Math.round(span * 0.25));
    yMin = Math.max(0, Math.floor((rawMin - pad) / 5) * 5);
    yMax = Math.min(100, Math.ceil((rawMax + pad) / 5) * 5);
  }

  if (yMax - yMin < 15) {
    if (yMax <= 85) yMax = Math.min(100, yMin + 20);
    else yMin = Math.max(0, yMax - 20);
  }

  const mid = Math.round((yMin + yMax) / 2);
  return { yMin, yMax, ticks: [yMax, mid, yMin] };
}

function shortLabel(text, maxLen = 9) {
  const s = String(text || '').trim();
  if (s.length <= maxLen) return s;
  return `${s.slice(0, maxLen - 1)}…`;
}

/**
 * Pure React Native smooth filled area chart with monotone cubic interpolation.
 * Data point shape: { label, value, obtained?, max_marks?, date? }
 */
export default function SmoothAreaChart({
  points = [],
  height = 128,
  unitSuffix = '%',
  emptyText = 'No trend data available yet',
  detailFormatter,
  showPointLabels = true,
  showXAxisLabels = true,
}) {
  const [plotWidth, setPlotWidth] = useState(0);
  const [selectedIdx, setSelectedIdx] = useState(null);
  const revealAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    setSelectedIdx(points.length ? points.length - 1 : null);
    revealAnim.setValue(0);
    Animated.timing(revealAnim, {
      toValue: 1,
      duration: 520,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [points.length, revealAnim]);

  const numericValues = useMemo(
    () => points.map((p) => Number(p?.value || 0)),
    [points]
  );

  const { yMin, yMax, ticks } = useMemo(
    () => computeAdaptiveBounds(numericValues),
    [numericValues]
  );

  const chartData = useMemo(() => {
    if (!plotWidth || points.length === 0) {
      return { coords: [], slices: [], segments: [] };
    }

    const padX = points.length === 1 ? plotWidth / 2 : 18;
    const padTop = 22;
    const padBottom = 10;
    const innerH = Math.max(40, height - padTop - padBottom);
    const innerW = Math.max(10, plotWidth - padX * 2);
    const range = yMax - yMin || 1;

    const toY = (val) => {
      const clamped = Math.max(yMin, Math.min(yMax, Number(val || 0)));
      const norm = (clamped - yMin) / range;
      return padTop + innerH * (1 - norm);
    };

    const coords = points.map((pt, idx) => {
      const x =
        points.length === 1
          ? plotWidth / 2
          : padX + (idx / (points.length - 1)) * innerW;
      const y = toY(pt.value);
      return { x, y, pt, idx };
    });

    if (coords.length === 1) {
      return { coords, slices: [], segments: [], baselineY: padTop + innerH };
    }

    const xs = coords.map((c) => c.x);
    const ys = coords.map((c) => c.y);
    const evaluate = buildMonotoneEvaluator(xs, ys);

    const startX = xs[0];
    const endX = xs[xs.length - 1];
    const spanX = Math.max(1, endX - startX);
    const sliceCount = Math.min(84, Math.max(36, Math.round(spanX / 3)));
    const step = spanX / sliceCount;
    const baselineY = padTop + innerH;

    const samples = [];
    for (let i = 0; i <= sliceCount; i++) {
      const sx = startX + i * step;
      const sy = evaluate(sx);
      samples.push({ x: sx, y: sy });
    }

    const slices = samples.slice(0, -1).map((s, i) => {
      const next = samples[i + 1];
      const avgY = (s.y + next.y) / 2;
      const h = Math.max(1, baselineY - avgY);
      return {
        key: `sl-${i}`,
        left: s.x,
        top: avgY,
        width: step + 0.8,
        height: h,
      };
    });

    const segments = [];
    for (let i = 0; i < samples.length - 1; i++) {
      const p1 = samples[i];
      const p2 = samples[i + 1];
      const dx = p2.x - p1.x;
      const dy = p2.y - p1.y;
      const len = Math.hypot(dx, dy);
      const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
      const cx = (p1.x + p2.x) / 2;
      const cy = (p1.y + p2.y) / 2;
      segments.push({
        key: `sg-${i}`,
        left: cx - len / 2,
        top: cy - 1.25,
        width: len + 0.9,
        angle,
      });
    }

    return { coords, slices, segments, baselineY };
  }, [plotWidth, points, height, yMin, yMax, showPointLabels]);

  if (!points || points.length === 0) {
    return (
      <View style={styles.emptyBox}>
        <Text style={styles.emptyText}>{emptyText}</Text>
      </View>
    );
  }

  const activePoint =
    selectedIdx !== null && points[selectedIdx] ? points[selectedIdx] : null;

  return (
    <View style={styles.wrapper}>
      <Animated.View
        style={[
          styles.chartRow,
          {
            opacity: revealAnim,
            transform: [
              {
                translateY: revealAnim.interpolate({
                  inputRange: [0, 1],
                  outputRange: [6, 0],
                }),
              },
            ],
          },
        ]}
      >
        {/* Adaptive Y-axis */}
        <View style={[styles.yAxis, { height }]}>
          {ticks.map((t, i) => (
            <Text key={`tick-${i}`} style={styles.yLabel}>
              {t}%
            </Text>
          ))}
        </View>

        {/* Plot canvas */}
        <View
          style={[styles.plotArea, { height }]}
          onLayout={(e) => setPlotWidth(e.nativeEvent.layout.width)}
        >
          {/* Subtle horizontal grid lines */}
          {[0.16, 0.5, 0.88].map((ratio, idx) => (
            <View
              key={`grid-${idx}`}
              style={[styles.gridLine, { top: height * ratio }]}
            />
          ))}

          {/* Single-point pillar highlight */}
          {chartData.coords.length === 1 && (
            <View
              style={[
                styles.singlePillar,
                {
                  left: chartData.coords[0].x - 16,
                  top: chartData.coords[0].y,
                  height: Math.max(
                    8,
                    (chartData.baselineY || height - 10) - chartData.coords[0].y
                  ),
                },
              ]}
            />
          )}

          {/* Soft indigo-to-transparent layered gradient fill under the curve */}
          {chartData.slices.map((s) => (
            <View
              key={s.key}
              pointerEvents="none"
              style={[
                styles.areaSlice,
                {
                  left: s.left,
                  top: s.top,
                  width: s.width,
                  height: s.height,
                },
              ]}
            >
              <View style={styles.gradTop} />
              <View style={styles.gradMid} />
              <View style={styles.gradBot} />
            </View>
          ))}

          {/* Smooth continuous monotone curve */}
          {chartData.segments.map((seg) => (
            <View
              key={seg.key}
              pointerEvents="none"
              style={[
                styles.curveSeg,
                {
                  left: seg.left,
                  top: seg.top,
                  width: seg.width,
                  transform: [{ rotate: `${seg.angle}deg` }],
                },
              ]}
            />
          ))}

          {/* Tappable data points & percentage labels */}
          {chartData.coords.map(({ x, y, pt, idx }) => {
            const isSelected = selectedIdx === idx;
            return (
              <React.Fragment key={`pt-${idx}`}>
                {(showPointLabels || isSelected) && (
                  <View
                    pointerEvents="none"
                    style={[
                      styles.valPill,
                      {
                        left: Math.max(2, Math.min(plotWidth - 46, x - 22)),
                        top: Math.max(0, y - 22),
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.valText,
                        isSelected && styles.valTextSelected,
                      ]}
                    >
                      {Math.round(Number(pt.value || 0))}
                      {unitSuffix}
                    </Text>
                  </View>
                )}

                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={() => setSelectedIdx(idx)}
                  hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                  style={[
                    styles.dotTouch,
                    {
                      left: x - 14,
                      top: y - 14,
                    },
                  ]}
                >
                  <View
                    style={[
                      styles.dotOuter,
                      isSelected && styles.dotOuterSelected,
                    ]}
                  >
                    <View
                      style={[
                        styles.dotInner,
                        isSelected && styles.dotInnerSelected,
                      ]}
                    />
                  </View>
                </TouchableOpacity>
              </React.Fragment>
            );
          })}
        </View>
      </Animated.View>

      {/* X-axis labels */}
      {showXAxisLabels && (
        <View style={styles.xAxisRow}>
          <View style={styles.yAxisSpacer} />
          <View style={styles.xLabelsWrap}>
            {points.map((pt, idx) => {
              const isSelected = selectedIdx === idx;
              return (
                <TouchableOpacity
                  key={`xl-${idx}`}
                  onPress={() => setSelectedIdx(idx)}
                  style={styles.xLabelTouch}
                >
                  <Text
                    numberOfLines={1}
                    style={[
                      styles.xLabel,
                      isSelected && styles.xLabelSelected,
                    ]}
                  >
                    {shortLabel(pt.label, points.length > 4 ? 7 : 10)}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      )}

      {/* Selected point detail strip */}
      {activePoint && (
        <View style={styles.detailStrip}>
          <View style={styles.detailDot} />
          <Text style={styles.detailText} numberOfLines={1}>
            {detailFormatter
              ? detailFormatter(activePoint)
              : !showPointLabels
                ? `${activePoint.label}${
                    activePoint.obtained != null && activePoint.max_marks != null
                      ? ` • ${activePoint.obtained}/${activePoint.max_marks}`
                      : ''
                  }${activePoint.date ? ` • ${activePoint.date}` : ''}`
                : `${activePoint.label}: ${Math.round(
                    Number(activePoint.value || 0)
                  )}${unitSuffix}${
                    activePoint.obtained != null && activePoint.max_marks != null
                      ? ` (${activePoint.obtained}/${activePoint.max_marks})`
                      : ''
                  }${activePoint.date ? ` • ${activePoint.date}` : ''}`}
          </Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    marginTop: 4,
  },
  emptyBox: {
    paddingVertical: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F8F9FC',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: BORDER,
  },
  emptyText: {
    fontSize: 12,
    color: SLATE,
    fontWeight: '600',
  },
  chartRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
  },
  yAxis: {
    width: 34,
    justifyContent: 'space-between',
    paddingTop: 14,
    paddingBottom: 6,
    paddingRight: 4,
    alignItems: 'flex-end',
  },
  yAxisSpacer: {
    width: 34,
  },
  yLabel: {
    fontSize: 10,
    fontWeight: '600',
    color: SLATE,
  },
  plotArea: {
    flex: 1,
    position: 'relative',
    overflow: 'hidden',
  },
  gridLine: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 1,
    backgroundColor: '#ECEFF7',
  },
  singlePillar: {
    position: 'absolute',
    width: 32,
    borderTopLeftRadius: 8,
    borderTopRightRadius: 8,
    backgroundColor: 'rgba(101, 80, 217, 0.16)',
  },
  areaSlice: {
    position: 'absolute',
    overflow: 'hidden',
  },
  gradTop: {
    flex: 1.2,
    backgroundColor: 'rgba(101, 80, 217, 0.24)',
  },
  gradMid: {
    flex: 1.4,
    backgroundColor: 'rgba(101, 80, 217, 0.11)',
  },
  gradBot: {
    flex: 1.4,
    backgroundColor: 'rgba(101, 80, 217, 0.02)',
  },
  curveSeg: {
    position: 'absolute',
    height: 2.5,
    backgroundColor: INDIGO,
    borderRadius: 1.5,
  },
  valPill: {
    position: 'absolute',
    width: 44,
    alignItems: 'center',
  },
  valText: {
    fontSize: 10,
    fontWeight: '700',
    color: INK,
  },
  valTextSelected: {
    color: INDIGO,
    fontWeight: '800',
  },
  dotTouch: {
    position: 'absolute',
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dotOuter: {
    width: 11,
    height: 11,
    borderRadius: 6,
    backgroundColor: '#FFFFFF',
    borderWidth: 2.5,
    borderColor: INDIGO,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dotOuterSelected: {
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: SOFT_INDIGO,
    borderWidth: 2.5,
    borderColor: INDIGO,
  },
  dotInner: {
    width: 3,
    height: 3,
    borderRadius: 2,
    backgroundColor: INDIGO,
  },
  dotInnerSelected: {
    width: 5,
    height: 5,
    borderRadius: 3,
    backgroundColor: INDIGO,
  },
  xAxisRow: {
    flexDirection: 'row',
    marginTop: 4,
  },
  xLabelsWrap: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingHorizontal: 6,
  },
  xLabelTouch: {
    flex: 1,
    alignItems: 'center',
  },
  xLabel: {
    fontSize: 10,
    fontWeight: '600',
    color: SLATE,
  },
  xLabelSelected: {
    color: INDIGO,
    fontWeight: '700',
  },
  detailStrip: {
    marginTop: 8,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F5F3FF',
    borderRadius: 9,
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 8,
  },
  detailDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: INDIGO,
  },
  detailText: {
    flex: 1,
    fontSize: 13.5,
    fontWeight: '700',
    color: INK,
  },
});
