import React, { useState, useEffect } from 'react';
import {
  View, Text, StyleSheet, ScrollView, RefreshControl,
  ActivityIndicator, TouchableOpacity, Modal, TextInput, Linking, Alert, Image, Share
} from 'react-native';
import { theme } from '../theme';
import { parentApi, getApiBase, formatUserError, isPlanRestrictedError } from '../api';
import FeatureUnavailableCard from '../components/FeatureUnavailableCard';

export default function FeesScreen({ user = {}, activeChild = null } = {}) {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);
  const [dues, setDues] = useState(null);
  const [schoolConfig, setSchoolConfig] = useState(null);

  // Payment Checkout Modal
  const [showCheckout, setShowCheckout] = useState(false);
  const [selectedItem, setSelectedItem] = useState(null);
  const [payAmount, setPayAmount] = useState('');
  const [paymentMode, setPaymentMode] = useState('UPI'); // UPI | CARD | NET_BANKING
  const [userUtr, setUserUtr] = useState('');
  const [paying, setPaying] = useState(false);

  // Verified Receipt Modal
  const [receiptVisible, setReceiptVisible] = useState(false);
  const [receiptLoading, setReceiptLoading] = useState(false);
  const [receiptError, setReceiptError] = useState(null);
  const [receiptModal, setReceiptModal] = useState(null);

  const studentId = activeChild?.student_id;
  const schoolId = activeChild?.school_id || user?.school_id;
  const schoolPaymentInfo = dues?.school_payment_info || schoolConfig;

  const loadData = async () => {
    if (!studentId) { setLoading(false); return; }
    try {
      setError(null);
      const [duesRes, configRes] = await Promise.all([
        parentApi.getStudentFeeDues(studentId),
        schoolId ? parentApi.getFeeConfig(schoolId).catch(() => null) : Promise.resolve(null),
      ]);
      setDues(duesRes);
      setSchoolConfig(configRes);
    } catch (e) {
      setError(formatUserError(e, 'Unable to load fee details at this time.'));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    setDues(null);
    setReceiptVisible(false);
    setReceiptModal(null);
    setReceiptError(null);
    setShowCheckout(false);
    setSelectedItem(null);
    setError(null);
    setLoading(true);
    loadData();
  }, [studentId]);

  const onRefresh = () => { setRefreshing(true); loadData(); };

  const handleStartPayment = (item = null) => {
    const summaryPayable = dues?.summary?.currently_payable_amount ?? dues?.summary?.total_balance_outstanding ?? 0;
    const dueVal = item ? Number(item.net_due ?? 0) : Number(summaryPayable);
    if (dueVal <= 0) {
      Alert.alert('No Payable Balance', 'This installment has no outstanding payable balance.');
      return;
    }
    setSelectedItem(item);
    setPayAmount(String(dueVal));
    setUserUtr('');
    setShowCheckout(true);
  };

  const handleCompletePayment = async () => {
    const num = parseFloat(payAmount);
    if (isNaN(num) || num <= 0) {
      Alert.alert('Invalid Amount', 'Please enter a valid amount to pay.');
      return;
    }
    if (!userUtr.trim()) {
      Alert.alert('Transaction Reference Required', 'Please enter your bank payment UTR / Transaction Reference number.');
      return;
    }

    setPaying(true);
    try {
      const orderRef = `ORD-${Date.now()}-${String(studentId || '').slice(0, 4)}`;
      const utrRef = userUtr.trim();

      const data = await parentApi.verifyFeeOrder({
        school_id: schoolId,
        student_id: studentId,
        amount: num,
        order_ref: orderRef,
        utr_ref: utrRef,
        payment_mode: paymentMode,
        fee_structure_id: selectedItem?.structure_id || 'ad_hoc',
        academic_year: dues?.academic_year || undefined,
      });

      setShowCheckout(false);

      if (data?.status === 'pending_verification') {
        Alert.alert(
          'Submitted for Verification',
          data.message || 'Your transaction reference has been recorded and is awaiting school accountant verification before a receipt is issued.'
        );
        loadData();
        return;
      }

      if (data?.receipt_no) {
        await handleViewReceipt(data.receipt_no);
      }
      loadData();
    } catch (err) {
      Alert.alert('Payment Notice', formatUserError(err, 'Transaction could not be recorded. Please verify your reference number or contact school office.'));
    } finally {
      setPaying(false);
    }
  };

  const handleViewReceipt = async (receiptNo) => {
    if (!receiptNo) {
      Alert.alert('Receipt Notice', 'No receipt number was provided.');
      return;
    }
    setReceiptVisible(true);
    setReceiptLoading(true);
    setReceiptError(null);
    setReceiptModal(null);
    try {
      const res = await parentApi.getFeeReceipt(receiptNo);
      if (!res || !res.receipt_no) {
        throw new Error('Receipt details are incomplete or unavailable.');
      }
      setReceiptModal(res);
    } catch (e) {
      setReceiptError(formatUserError(e, 'Could not load official receipt details.'));
    } finally {
      setReceiptLoading(false);
    }
  };

  const handleOpenOfficialReceipt = (receiptNo, sig = null) => {
    const base = parentApi.getFeeReceiptHtmlUrl(receiptNo);
    const url = sig ? `${base}${base.includes('?') ? '&' : '?'}sig=${encodeURIComponent(sig)}` : base;
    Linking.openURL(url).catch(() => Alert.alert('Cannot Open', 'Could not open printable official receipt.'));
  };

  const handleShareReceipt = async (receipt) => {
    if (!receipt?.receipt_no) return;
    const sigParam = receipt.receipt_sig ? `?sig=${encodeURIComponent(receipt.receipt_sig)}` : '';
    const verifyUrl = `${getApiBase()}/fees/verify-receipt/${encodeURIComponent(receipt.receipt_no)}${sigParam}`;
    const lines = [
      `${receipt.school?.name || 'School Fee Receipt'}`,
      `Receipt No: ${receipt.receipt_no}`,
      `Date: ${receipt.payment_date || 'N/A'}`,
      `Student: ${receipt.student?.name || ''} (${receipt.student?.admission_no || ''})`,
      `Class: ${receipt.student?.grade || ''}-${receipt.student?.section || ''}`,
      `Fee Head: ${receipt.fee_head || ''} (${receipt.installment_name || 'Installment'})`,
      `Amount Paid: ₹${Number(receipt.total_paid || 0).toLocaleString('en-IN')}`,
      `Payment Mode: ${receipt.payment_mode || ''}`,
      `Verify: ${verifyUrl}`,
    ];
    try {
      await Share.share({ message: lines.join('\n'), title: `Receipt ${receipt.receipt_no}` });
    } catch (e) {
      Alert.alert('Share Failed', 'Could not share receipt.');
    }
  };

  const handleOpenPublicVerify = (receiptNo, sig = null) => {
    const sigParam = sig ? `?sig=${encodeURIComponent(sig)}` : '';
    const url = `${getApiBase()}/fees/verify-receipt/${encodeURIComponent(receiptNo)}${sigParam}`;
    Linking.openURL(url).catch(e => Alert.alert('Cannot Open', 'Could not open verification URL.'));
  };

  if (loading) {
    return <View style={styles.center}><ActivityIndicator size="large" color={theme.colors.primary} /></View>;
  }

  if (error) {
    if (isPlanRestrictedError(error)) {
      return (
        <ScrollView
          style={styles.container}
          contentContainerStyle={styles.content}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        >
          <FeatureUnavailableCard
            icon="💳"
            title="Fee Management Not Activated"
            subtitle="The digital fee ledger and online receipt system has not been activated by your school administration yet. Ledger details will appear here once enabled."
            onRetry={loadData}
          />
        </ScrollView>
      );
    }
    return (
      <View style={styles.center}>
        <Text style={{ fontSize: 40, marginBottom: 12 }}>💳</Text>
        <Text style={styles.errorText}>{error}</Text>
        <TouchableOpacity style={styles.retryBtn} onPress={loadData}>
          <Text style={styles.retryText}>Retry</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const summary = dues?.summary || {};
  const totalAcademicFees = Number(summary.total_fee_expected ?? 0);
  const totalPaid = Number(summary.total_fee_paid ?? 0);
  const remainingBaseFees = Number(summary.remaining_base_fees ?? 0);
  const latePaymentFine = Number(summary.accrued_fines ?? 0);
  const totalPayable = Number(summary.currently_payable_amount ?? summary.total_balance_outstanding ?? 0);
  const totalOutstanding = Number(summary.total_balance_outstanding ?? totalPayable);
  const futureInstallments = Number(summary.future_installments_amount ?? 0);

  const items = dues?.breakdown || [];
  const paidList = dues?.history || [];

  const getStatusMeta = (statusStr) => {
    const s = String(statusStr || 'DUE').toUpperCase();
    switch (s) {
      case 'PAID':
        return { label: '✓ Paid', bg: '#ECFDF5', color: '#059669' };
      case 'WAIVED':
        return { label: '✓ Waived', bg: '#F5F3FF', color: '#7C3AED' };
      case 'PARTIALLY_PAID':
        return { label: 'Partially Paid', bg: '#FEF3C7', color: '#B45309' };
      case 'OVERDUE':
        return { label: 'Overdue', bg: '#FFF1F2', color: '#E11D48' };
      case 'UPCOMING':
        return { label: 'Upcoming', bg: '#EFF6FF', color: '#2563EB' };
      case 'DUE':
      default:
        return { label: 'Due', bg: '#FEF3C7', color: '#D97706' };
    }
  };

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
    >
      {/* Academic Year Banner */}
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
        <Text style={{ fontSize: 13, fontWeight: '700', color: theme.colors.textSecondary }}>
          Academic Session {dues?.academic_year || '—'}
        </Text>
        {futureInstallments > 0 && (
          <Text style={{ fontSize: 11.5, fontWeight: '600', color: '#2563EB' }}>
            Future Installments: ₹{futureInstallments.toLocaleString('en-IN')}
          </Text>
        )}
      </View>

      {/* 5-Metric Fee Summary */}
      <View style={styles.kpiRow}>
        <View style={[styles.kpiCard, { flex: 1 }]}>
          <Text style={styles.kpiLabel}>TOTAL ACADEMIC FEES</Text>
          <Text style={styles.kpiValue}>₹{totalAcademicFees.toLocaleString('en-IN')}</Text>
          <Text style={styles.kpiSub}>Assigned Base</Text>
        </View>
        <View style={[styles.kpiCard, { flex: 1 }]}>
          <Text style={styles.kpiLabel}>TOTAL PAID</Text>
          <Text style={[styles.kpiValue, { color: theme.colors.emerald }]}>
            ₹{totalPaid.toLocaleString('en-IN')}
          </Text>
          <Text style={styles.kpiSub}>Verified Receipts</Text>
        </View>
      </View>

      <View style={[styles.kpiRow, { marginTop: 10 }]}>
        <View style={[styles.kpiCard, { flex: 1 }]}>
          <Text style={styles.kpiLabel}>REMAINING BASE FEES</Text>
          <Text style={[styles.kpiValue, { fontSize: 19, color: remainingBaseFees > 0 ? '#EA580C' : theme.colors.emerald }]}>
            ₹{remainingBaseFees.toLocaleString('en-IN')}
          </Text>
          <Text style={styles.kpiSub}>Principal Balance</Text>
        </View>
        <View style={[styles.kpiCard, { flex: 1 }]}>
          <Text style={styles.kpiLabel}>LATE PAYMENT FINE</Text>
          <Text style={[styles.kpiValue, { fontSize: 19, color: latePaymentFine > 0 ? '#B91C1C' : theme.colors.textMuted }]}>
            ₹{latePaymentFine.toLocaleString('en-IN')}
          </Text>
          <Text style={styles.kpiSub}>Unpaid Penalties</Text>
        </View>
      </View>

      <View style={[styles.kpiCard, { marginTop: 10, borderColor: totalPayable > 0 ? '#FECACA' : '#A7F3D0', backgroundColor: totalPayable > 0 ? '#FFFBFB' : '#F0FDF4' }]}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <View>
            <Text style={styles.kpiLabel}>TOTAL PAYABLE</Text>
            <Text style={[styles.kpiValue, { color: totalPayable > 0 ? theme.colors.rose : theme.colors.emerald }]}>
              ₹{totalPayable.toLocaleString('en-IN')}
            </Text>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={styles.kpiSub}>
              {totalPayable > 0 ? 'Currently Due (Incl. Fines)' : 'No Immediate Dues ✓'}
            </Text>
            {totalOutstanding !== totalPayable && (
              <Text style={[styles.kpiSub, { color: '#475569' }]}>
                Total Outstanding: ₹{totalOutstanding.toLocaleString('en-IN')}
              </Text>
            )}
          </View>
        </View>
      </View>

      {/* Concessions & Waivers Banner (if any) */}
      {(Number(summary.approved_concessions || 0) > 0 || Number(summary.approved_waivers || 0) > 0) && (
        <View style={[styles.kpiCard, { marginTop: 10, borderColor: '#DDD6FE', backgroundColor: '#F5F3FF' }]}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text style={[styles.kpiLabel, { color: '#6D28D9' }]}>SCHOLARSHIPS, CONCESSIONS &amp; WAIVERS</Text>
            <Text style={{ fontSize: 15, fontWeight: '800', color: '#6D28D9' }}>
              − ₹{Number(summary.approved_waivers || summary.approved_concessions || 0).toLocaleString('en-IN')}
            </Text>
          </View>
        </View>
      )}

      {/* Pay Full Dues CTA */}
      {totalPayable > 0 && (
        <TouchableOpacity
          style={[styles.payCtaBtn, { marginTop: 14 }]}
          onPress={() => handleStartPayment(null)}
          activeOpacity={0.85}
        >
          <Text style={styles.payCtaText}>⚡ Pay Total Payable Online (₹{totalPayable.toLocaleString('en-IN')}) →</Text>
        </TouchableOpacity>
      )}

      {/* Grouped Fee Ledger Sections */}
      {items.length === 0 ? (
        <View style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>📋 Fee Installments</Text>
          <Text style={styles.emptyNote}>No fee structures found for this session.</Text>
        </View>
      ) : (
        [
          { key: 'MANDATORY', title: '📚 Academic Fees', subtitle: 'Core school tuition & mandatory class fees' },
          { key: 'OPTIONAL_SERVICE', title: '🚌 Transport & Optional Services', subtitle: 'Enrolled bus routes, hostel & meal services' },
          { key: 'ACTIVITY_GROUP', title: '🤖 Clubs, Activities & Trips', subtitle: 'Co-curricular clubs, sports & excursions' },
          { key: 'INDIVIDUAL', title: '🧾 Individual Charges', subtitle: 'Student-specific fees & adjustments' },
        ].map((grp) => {
          const groupItems = items.filter((it) => {
            const t = String(it.applicability_type || 'MANDATORY').toUpperCase();
            return t === grp.key;
          });
          if (groupItems.length === 0) return null;

          return (
            <View key={grp.key} style={styles.sectionCard}>
              <Text style={styles.sectionTitle}>{grp.title}</Text>
              <Text style={styles.sectionSubtitle}>{grp.subtitle}</Text>
              <View style={{ marginTop: 12, gap: 10 }}>
                {groupItems.map((item, idx) => {
                  const statusUpper = String(item.status || 'DUE').toUpperCase();
                  const netDue = item.net_due != null ? Number(item.net_due) : null;
                  const baseAmt = Number(item.base_amount ?? 0);
                  const amtPaid = Number(item.amount_paid ?? 0);
                  const baseBal = item.base_balance != null ? Number(item.base_balance) : Math.max(0, baseAmt - amtPaid);
                  const lateFine = Number(item.late_fine ?? 0);
                  const concAmt = Number(item.concession_amount ?? 0);
                  const isSettled = statusUpper === 'PAID' || statusUpper === 'WAIVED';
                  const isEligible = item.is_eligible_for_payment !== undefined
                    ? Boolean(item.is_eligible_for_payment)
                    : (!isSettled && netDue != null && netDue > 0);
                  const meta = getStatusMeta(statusUpper);

                  return (
                    <TouchableOpacity
                      key={item.structure_id || idx}
                      style={[styles.feeRow, isSettled && styles.feeRowPaid]}
                      onPress={() => isEligible && handleStartPayment(item)}
                      disabled={!isEligible}
                      activeOpacity={0.7}
                    >
                      <View style={{ flex: 1, paddingRight: 8 }}>
                        <Text style={styles.feeName}>
                          {item.fee_head} ({item.installment_name || 'Term'})
                          {item.service_group_identifier ? ` • ${item.service_group_identifier}` : ''}
                        </Text>
                        <Text style={styles.feeMeta}>
                          Due: {item.due_date || 'N/A'} • Original: ₹{baseAmt.toLocaleString('en-IN')} • Paid: ₹{amtPaid.toLocaleString('en-IN')}
                        </Text>
                        <Text style={styles.feeMeta}>
                          Rem. Base: ₹{baseBal.toLocaleString('en-IN')}
                          {concAmt > 0 ? ` • Concession: ₹${concAmt.toLocaleString('en-IN')}` : ''}
                          {lateFine > 0 ? ` • Late Fine: ₹${lateFine.toLocaleString('en-IN')}` : ''}
                        </Text>
                      </View>

                      <View style={{ alignItems: 'flex-end' }}>
                        <Text style={[styles.feeAmount, isSettled && { color: theme.colors.emerald }]}>
                          {netDue != null ? `₹${netDue.toLocaleString('en-IN')}` : '—'}
                        </Text>
                        <View style={[styles.statusPill, { backgroundColor: meta.bg }]}>
                          <Text style={[styles.statusText, { color: meta.color }]}>
                            {meta.label}
                          </Text>
                        </View>
                      </View>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          );
        })
      )}

      {/* School Official Bank & QR Payment Info */}
      {Boolean(schoolPaymentInfo?.bank_account_no || schoolPaymentInfo?.upi_vpa || schoolPaymentInfo?.qr_code_url) && (
        <View style={styles.bankCard}>
          <Text style={styles.bankTitle}>🏦 School Official Bank & QR Payment</Text>
          <Text style={styles.bankSubtitle}>Pay directly via UPI QR or NEFT/IMPS bank transfer</Text>

          {Boolean(schoolPaymentInfo?.bank_name) && (
            <View style={styles.bankRow}>
              <Text style={styles.bankLabel}>Bank Name</Text>
              <Text style={styles.bankValue}>{schoolPaymentInfo.bank_name}</Text>
            </View>
          )}

          {Boolean(schoolPaymentInfo?.bank_account_no) && (
            <View style={styles.bankRow}>
              <Text style={styles.bankLabel}>Account Number</Text>
              <Text style={styles.bankValue}>{schoolPaymentInfo.bank_account_no}</Text>
            </View>
          )}

          {Boolean(schoolPaymentInfo?.bank_ifsc) && (
            <View style={styles.bankRow}>
              <Text style={styles.bankLabel}>IFSC Code</Text>
              <Text style={styles.bankValue}>{schoolPaymentInfo.bank_ifsc}</Text>
            </View>
          )}

          {Boolean(schoolPaymentInfo?.bank_account_holder) && (
            <View style={styles.bankRow}>
              <Text style={styles.bankLabel}>Beneficiary Name</Text>
              <Text style={styles.bankValue}>{schoolPaymentInfo.bank_account_holder}</Text>
            </View>
          )}

          {Boolean(schoolPaymentInfo?.upi_vpa) && (
            <View style={styles.bankRow}>
              <Text style={styles.bankLabel}>Official UPI ID</Text>
              <Text style={styles.bankValue}>{schoolPaymentInfo.upi_vpa}</Text>
            </View>
          )}

          {Boolean(schoolPaymentInfo?.qr_code_url) && (
            <View style={styles.qrContainer}>
              <Image source={{ uri: schoolPaymentInfo.qr_code_url }} style={styles.qrImage} resizeMode="contain" />
              <Text style={styles.qrHint}>Scan school QR code to pay directly</Text>
            </View>
          )}

          {Boolean(schoolPaymentInfo?.payment_instructions) && (
            <Text style={styles.instructionsText}>
              💡 Note: {schoolPaymentInfo.payment_instructions}
            </Text>
          )}
        </View>
      )}

      {/* Paid Receipts History with QR Verification */}
      <View style={styles.sectionCard}>
        <Text style={styles.sectionTitle}>🧾 Verified Payment Receipts</Text>
        <Text style={styles.sectionSubtitle}>Official school receipts with verification QR code</Text>

        {paidList.length === 0 ? (
          <Text style={styles.emptyNote}>No payment receipts recorded yet.</Text>
        ) : (
          <View style={{ marginTop: 12, gap: 10 }}>
            {paidList.map((p, idx) => (
              <TouchableOpacity
                key={idx}
                style={styles.receiptRow}
                onPress={() => handleViewReceipt(p.receipt_no)}
                activeOpacity={0.7}
              >
                <View>
                  <Text style={styles.receiptNoText}>Doc #{p.receipt_no}</Text>
                  <Text style={styles.receiptMetaText}>
                    {p.payment_date || p.date} • {p.payment_mode || 'ONLINE'}
                  </Text>
                </View>

                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={styles.receiptAmountText}>
                    ₹{(p.amount_paid || p.total_paid || 0).toLocaleString('en-IN')}
                  </Text>
                  <Text style={styles.qrBadgeText}>🛡️ QR Verified</Text>
                </View>
              </TouchableOpacity>
            ))}
          </View>
        )}
      </View>

      {/* Checkout Modal */}
      {showCheckout && (
        <Modal visible={showCheckout} transparent animationType="slide">
          <View style={styles.modalOverlay}>
            <View style={styles.modalCard}>
              <Text style={styles.modalTitle}>School Fee Payment</Text>
              <Text style={styles.modalSubtitle}>
                {schoolConfig?.upi_account_name || activeChild?.school_name || user?.school_name || 'School'}
              </Text>

              {/* Amount Input */}
              <Text style={styles.fieldLabel}>Amount to Pay (INR)</Text>
              <TextInput
                style={styles.amountInput}
                value={payAmount}
                onChangeText={setPayAmount}
                keyboardType="numeric"
              />

              {/* Payment Mode */}
              <Text style={styles.fieldLabel}>Select Payment Mode</Text>
              <View style={styles.modeRow}>
                {[
                  { id: 'UPI', label: '⚡ UPI / QR', sub: schoolConfig?.upi_vpa || 'schoolfees@upi' },
                  { id: 'CARD', label: '💳 Debit / Card', sub: 'Visa / RuPay / MC' },
                ].map((m) => (
                  <TouchableOpacity
                    key={m.id}
                    style={[styles.modeCard, paymentMode === m.id && styles.modeCardActive]}
                    onPress={() => setPaymentMode(m.id)}
                  >
                    <Text style={[styles.modeLabel, paymentMode === m.id && styles.modeLabelActive]}>
                      {m.label}
                    </Text>
                    <Text style={styles.modeSub}>{m.sub}</Text>
                  </TouchableOpacity>
                ))}
              </View>

              {/* Bank UTR / Reference */}
              <Text style={styles.fieldLabel}>Bank UTR / Transaction Reference No *</Text>
              <TextInput
                style={[styles.amountInput, { fontSize: 14, height: 42, fontFamily: 'monospace' }]}
                value={userUtr}
                onChangeText={setUserUtr}
                placeholder="e.g. 423819024819 (from your UPI or bank app)"
              />

              <View style={styles.modalActions}>
                <TouchableOpacity
                  style={styles.cancelBtn}
                  onPress={() => setShowCheckout(false)}
                >
                  <Text style={styles.cancelText}>Cancel</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.confirmPayBtn}
                  onPress={handleCompletePayment}
                  disabled={paying}
                >
                  {paying ? (
                    <ActivityIndicator color="#FFFFFF" />
                  ) : (
                    <Text style={styles.confirmPayText}>Authorize Payment →</Text>
                  )}
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>
      )}

      {/* Verified Receipt Modal with QR */}
      {receiptVisible && (
        <Modal visible={receiptVisible} transparent animationType="fade">
          <View style={styles.modalOverlay}>
            <View style={styles.receiptModalCard}>
              {receiptLoading ? (
                <View style={{ paddingVertical: 40, alignItems: 'center', gap: 12 }}>
                  <ActivityIndicator size="large" color={theme.colors.primary} />
                  <Text style={{ fontSize: 13, color: theme.colors.textSecondary, fontWeight: '600' }}>
                    Loading official receipt...
                  </Text>
                </View>
              ) : receiptError || !receiptModal?.receipt_no ? (
                <View style={{ paddingVertical: 20, alignItems: 'center', gap: 12 }}>
                  <Text style={{ fontSize: 28 }}>⚠️</Text>
                  <Text style={{ fontSize: 16, fontWeight: '800', color: '#991B1B' }}>Receipt Unavailable</Text>
                  <Text style={{ fontSize: 13, color: theme.colors.textSecondary, textAlign: 'center' }}>
                    {receiptError || 'Could not retrieve official receipt details.'}
                  </Text>
                  <TouchableOpacity
                    style={[styles.closeReceiptBtn, { width: '100%', marginTop: 8 }]}
                    onPress={() => { setReceiptVisible(false); setReceiptModal(null); setReceiptError(null); }}
                  >
                    <Text style={styles.closeReceiptText}>Close</Text>
                  </TouchableOpacity>
                </View>
              ) : (
                <>
                  <View style={styles.receiptHeader}>
                    <Text style={styles.receiptSchoolName}>{receiptModal.school?.name || 'School Fee Receipt'}</Text>
                    {!!receiptModal.school?.address && (
                      <Text style={[styles.receiptSubHeader, { marginTop: 2 }]}>{receiptModal.school.address}</Text>
                    )}
                    <Text style={styles.receiptSubHeader}>OFFICIAL FEE PAYMENT RECEIPT</Text>
                    {receiptModal.verified && receiptModal.qr_verification_token ? (
                      <View style={styles.sealPill}>
                        <Text style={styles.sealPillText}>✓ Cryptographically Sealed & Verified</Text>
                      </View>
                    ) : (
                      <View style={[styles.sealPill, { backgroundColor: '#FEF3C7' }]}>
                        <Text style={[styles.sealPillText, { color: '#92400E' }]}>
                          {receiptModal.gateway_status === 'PENDING_VERIFICATION' ? 'Pending Accountant Verification' : 'Unverified Receipt'}
                        </Text>
                      </View>
                    )}
                  </View>

                  <View style={styles.receiptDetails}>
                    <View style={styles.recRow}>
                      <Text style={styles.recLbl}>Receipt No:</Text>
                      <Text style={styles.recVal}>{receiptModal.receipt_no}</Text>
                    </View>
                    <View style={styles.recRow}>
                      <Text style={styles.recLbl}>Payment Date:</Text>
                      <Text style={styles.recVal}>{receiptModal.payment_date || 'N/A'}</Text>
                    </View>
                    <View style={styles.recRow}>
                      <Text style={styles.recLbl}>Student:</Text>
                      <Text style={styles.recVal}>
                        {receiptModal.student?.name || 'N/A'} ({receiptModal.student?.admission_no || '—'})
                      </Text>
                    </View>
                    <View style={styles.recRow}>
                      <Text style={styles.recLbl}>Class:</Text>
                      <Text style={styles.recVal}>
                        {receiptModal.student?.grade || '—'}{receiptModal.student?.section ? `-${receiptModal.student.section}` : ''}
                      </Text>
                    </View>
                    <View style={styles.recRow}>
                      <Text style={styles.recLbl}>Fee Head:</Text>
                      <Text style={styles.recVal}>{receiptModal.fee_head || 'N/A'}</Text>
                    </View>
                    {!!receiptModal.installment_name && (
                      <View style={styles.recRow}>
                        <Text style={styles.recLbl}>Installment:</Text>
                        <Text style={styles.recVal}>{receiptModal.installment_name}</Text>
                      </View>
                    )}
                    <View style={styles.recRow}>
                      <Text style={styles.recLbl}>Payment Mode:</Text>
                      <Text style={styles.recVal}>{receiptModal.payment_mode || 'N/A'}</Text>
                    </View>

                    <View style={styles.recTotalRow}>
                      <Text style={styles.recTotalLbl}>TOTAL AMOUNT PAID:</Text>
                      <Text style={styles.recTotalVal}>₹{Number(receiptModal.total_paid || 0).toLocaleString('en-IN')}</Text>
                    </View>
                  </View>

                  {receiptModal.verified && receiptModal.qr_verification_token && (
                    <View style={styles.qrSection}>
                      <Text style={{ fontSize: 28 }}>🛡️</Text>
                      <Text style={styles.qrNote}>Tamper-Proof Verification Token</Text>
                      <Text style={styles.qrHash}>{receiptModal.qr_verification_token}</Text>

                      <TouchableOpacity
                        style={styles.verifyLinkBtn}
                        onPress={() => handleOpenPublicVerify(receiptModal.receipt_no, receiptModal.receipt_sig)}
                      >
                        <Text style={styles.verifyLinkText}>🔗 Verify Authenticity in Official Registry →</Text>
                      </TouchableOpacity>
                    </View>
                  )}

                  <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
                    <TouchableOpacity
                      style={[styles.closeReceiptBtn, { flex: 1, marginTop: 0, backgroundColor: theme.colors.primary }]}
                      onPress={() => handleOpenOfficialReceipt(receiptModal.receipt_no, receiptModal.receipt_sig)}
                    >
                      <Text style={styles.closeReceiptText}>Open / Print</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.closeReceiptBtn, { flex: 1, marginTop: 0, backgroundColor: '#0F766E' }]}
                      onPress={() => handleShareReceipt(receiptModal)}
                    >
                      <Text style={styles.closeReceiptText}>Share</Text>
                    </TouchableOpacity>
                  </View>

                  <TouchableOpacity
                    style={styles.closeReceiptBtn}
                    onPress={() => { setReceiptVisible(false); setReceiptModal(null); setReceiptError(null); }}
                  >
                    <Text style={styles.closeReceiptText}>Close Receipt</Text>
                  </TouchableOpacity>
                </>
              )}
            </View>
          </View>
        </Modal>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.bgMain },
  content: { padding: 16, paddingBottom: 40 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  errorText: { fontSize: 14, color: theme.colors.rose, textAlign: 'center', marginBottom: 12 },
  retryBtn: { backgroundColor: theme.colors.primary, paddingHorizontal: 16, paddingVertical: 8, borderRadius: 8 },
  retryText: { color: '#FFFFFF', fontWeight: '700' },
  kpiRow: { flexDirection: 'row', gap: 12, marginBottom: 16 },
  kpiCard: { backgroundColor: '#FFFFFF', borderRadius: theme.radius.lg, padding: 16, borderWidth: 1, borderColor: theme.colors.border, ...theme.shadows.card },
  kpiLabel: { fontSize: 10, fontWeight: '800', color: theme.colors.textMuted, letterSpacing: 0.5 },
  kpiValue: { fontSize: 24, fontWeight: '800', marginTop: 4 },
  kpiSub: { fontSize: 11, color: theme.colors.textSecondary, marginTop: 2 },
  payCtaBtn: { backgroundColor: theme.colors.primary, borderRadius: theme.radius.md, paddingVertical: 14, alignItems: 'center', marginBottom: 16, ...theme.shadows.card },
  payCtaText: { color: '#FFFFFF', fontWeight: '800', fontSize: 14 },
  sectionCard: { backgroundColor: '#FFFFFF', borderRadius: theme.radius.lg, padding: 18, borderWidth: 1, borderColor: theme.colors.border, marginBottom: 16, ...theme.shadows.card },
  sectionTitle: { fontSize: 15, fontWeight: '800', color: theme.colors.textPrimary },
  sectionSubtitle: { fontSize: 11, color: theme.colors.textSecondary, marginTop: 2 },
  emptyNote: { textAlign: 'center', color: theme.colors.textMuted, paddingVertical: 20, fontSize: 13 },
  feeRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: theme.colors.borderSubtle },
  feeRowPaid: { opacity: 0.6 },
  feeName: { fontSize: 13, fontWeight: '700', color: theme.colors.textPrimary },
  feeMeta: { fontSize: 11, color: theme.colors.textSecondary, marginTop: 2 },
  feeAmount: { fontSize: 14, fontWeight: '800', color: theme.colors.textPrimary },
  statusPill: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, marginTop: 4 },
  statusText: { fontSize: 10, fontWeight: '700' },
  receiptRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: theme.colors.borderSubtle },
  receiptNoText: { fontSize: 13, fontWeight: '700', color: theme.colors.primary },
  receiptMetaText: { fontSize: 11, color: theme.colors.textSecondary, marginTop: 2 },
  receiptAmountText: { fontSize: 13, fontWeight: '800', color: theme.colors.emerald },
  qrBadgeText: { fontSize: 10, fontWeight: '700', color: '#059669', marginTop: 2 },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(15,23,42,0.65)', justifyContent: 'flex-end' },
  modalCard: { backgroundColor: '#FFFFFF', borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 24, paddingBottom: 36 },
  modalTitle: { fontSize: 18, fontWeight: '800', color: theme.colors.textPrimary },
  modalSubtitle: { fontSize: 12, color: theme.colors.textSecondary, marginTop: 2, marginBottom: 16 },
  fieldLabel: { fontSize: 12, fontWeight: '700', color: theme.colors.textSecondary, marginBottom: 6 },
  amountInput: { borderWidth: 1, borderColor: theme.colors.border, borderRadius: 8, padding: 12, fontSize: 20, fontWeight: '800', color: theme.colors.primary, backgroundColor: '#F8FAFC', marginBottom: 14 },
  modeRow: { flexDirection: 'row', gap: 10, marginBottom: 20 },
  modeCard: { flex: 1, padding: 12, borderRadius: 8, borderWidth: 1, borderColor: theme.colors.border, backgroundColor: '#F8FAFC' },
  modeCardActive: { borderColor: theme.colors.primary, backgroundColor: theme.colors.primaryLight },
  modeLabel: { fontSize: 13, fontWeight: '700', color: theme.colors.textPrimary },
  modeLabelActive: { color: theme.colors.primary },
  modeSub: { fontSize: 10, color: theme.colors.textMuted, marginTop: 2 },
  modalActions: { flexDirection: 'row', gap: 10 },
  cancelBtn: { flex: 1, paddingVertical: 12, borderRadius: 8, borderWidth: 1, borderColor: theme.colors.border, alignItems: 'center' },
  cancelText: { fontSize: 14, fontWeight: '600', color: theme.colors.textSecondary },
  confirmPayBtn: { flex: 2, backgroundColor: theme.colors.primary, paddingVertical: 12, borderRadius: 8, alignItems: 'center' },
  confirmPayText: { fontSize: 14, fontWeight: '800', color: '#FFFFFF' },
  receiptModalCard: { backgroundColor: '#FFFFFF', borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 24, paddingBottom: 36, maxHeight: '90%' },
  receiptHeader: { alignItems: 'center', borderBottomWidth: 1, borderBottomColor: theme.colors.border, paddingBottom: 14, marginBottom: 14 },
  receiptSchoolName: { fontSize: 16, fontWeight: '900', color: theme.colors.textPrimary },
  receiptSubHeader: { fontSize: 11, color: theme.colors.textMuted, marginTop: 2 },
  sealPill: { backgroundColor: '#ECFDF5', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, marginTop: 6 },
  sealPillText: { fontSize: 10, fontWeight: '800', color: '#059669' },
  receiptDetails: { gap: 6, marginBottom: 14 },
  recRow: { flexDirection: 'row', justifyContent: 'space-between' },
  recLbl: { fontSize: 12, color: theme.colors.textSecondary },
  recVal: { fontSize: 12, fontWeight: '700', color: theme.colors.textPrimary },
  recTotalRow: { flexDirection: 'row', justifyContent: 'space-between', borderTopWidth: 1, borderTopColor: theme.colors.border, paddingTop: 8, marginTop: 8 },
  recTotalLbl: { fontSize: 13, fontWeight: '800', color: theme.colors.textPrimary },
  recTotalVal: { fontSize: 15, fontWeight: '900', color: theme.colors.emerald },
  qrSection: { alignItems: 'center', backgroundColor: '#F8FAFC', padding: 14, borderRadius: 8, marginBottom: 16 },
  qrNote: { fontSize: 11, fontWeight: '700', color: theme.colors.textSecondary, marginTop: 4 },
  qrHash: { fontSize: 10, color: theme.colors.textMuted, marginTop: 2 },
  verifyLinkBtn: { marginTop: 8 },
  verifyLinkText: { fontSize: 11, fontWeight: '800', color: theme.colors.primary },
  closeReceiptBtn: { backgroundColor: theme.colors.bgCardSubtle, paddingVertical: 12, borderRadius: 8, alignItems: 'center' },
  closeReceiptText: { fontSize: 13, fontWeight: '700', color: theme.colors.textSecondary },
  bankCard: { backgroundColor: '#F0FDF4', borderRadius: 14, padding: 16, borderWidth: 1, borderColor: '#BBF7D0', marginBottom: 16 },
  bankTitle: { fontSize: 14, fontWeight: '800', color: '#166534', marginBottom: 3 },
  bankSubtitle: { fontSize: 11, color: '#15803D', marginBottom: 12 },
  bankRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: '#DCFCE7' },
  bankLabel: { fontSize: 12, color: '#166534', fontWeight: '600' },
  bankValue: { fontSize: 12, color: '#14532D', fontWeight: '800' },
  qrContainer: { alignItems: 'center', marginTop: 12, paddingTop: 10, borderTopWidth: 1, borderTopColor: '#BBF7D0' },
  qrImage: { width: 140, height: 140, borderRadius: 10, borderWidth: 1, borderColor: '#86EFAC', backgroundColor: '#FFF', marginBottom: 6 },
  qrHint: { fontSize: 11, fontWeight: '700', color: '#166534' },
  instructionsText: { fontSize: 11, color: '#166534', backgroundColor: '#DCFCE7', padding: 8, borderRadius: 6, marginTop: 10, lineHeight: 16 },
});
