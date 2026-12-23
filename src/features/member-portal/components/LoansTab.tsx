import { getPortalToken } from '../services/portalApi';
import React, { useMemo, useState } from 'react';
import { VStack, HStack } from '@astryxdesign/core/Stack';
import { Heading, Text } from '@astryxdesign/core/Text';
import { Button } from '@astryxdesign/core/Button';
import { StatusBadge } from '../../../components/common/StatusBadge';
import { Spinner } from '@astryxdesign/core/Spinner';
import { Table, proportional, pixel } from '@astryxdesign/core/Table';
import type { TableColumn } from '@astryxdesign/core/Table';
import { formatRp } from '../../../utils/format';
import { LoanAttachmentsModal } from './LoanAttachmentsModal';
import { EarlySettlementSimulationCard } from './EarlySettlementSimulationCard';
import { LoanSummaryHeader } from './LoanSummaryHeader';
import type { PortalLoan, ScheduleRow, PaymentRow, MemberProfile } from '../types';

interface LoansTabProps {
  loans: PortalLoan[];
  selectedLoan: PortalLoan | null;
  setSelectedLoan: (loan: PortalLoan | null) => void;
  schedule: ScheduleRow[];
  scheduleLoading: boolean;
  payments: PaymentRow[];
  paymentsLoading: boolean;
  loadSchedule: (loan: PortalLoan) => void;
  setSchedule: (sched: ScheduleRow[]) => void;
  portalToken?: string | null;
  coopBank?: MemberProfile['coopBank'];
  memberName?: string;
  onReloadLoans?: () => void;
}

export const LoansTab: React.FC<LoansTabProps> = ({
  loans,
  selectedLoan,
  setSelectedLoan,
  schedule,
  scheduleLoading,
  payments,
  paymentsLoading,
  loadSchedule,
  setSchedule,
  portalToken,
  coopBank,
  memberName,
  onReloadLoans,
}) => {
  const [attachmentsModalLoan, setAttachmentsModalLoan] = useState<PortalLoan | null>(null);
  const remainingOnSchedule = useMemo(() => {
    return schedule.reduce((sum, row) => {
      const due =
        Number(row.principalAmount || 0) +
        Number(row.interestAmount || 0) +
        Number(row.lateFee || 0);
      const paid = Number(row.paidAmount || 0);
      return sum + Math.max(0, due - paid);
    }, 0);
  }, [schedule]);

  const scheduleCols: TableColumn<ScheduleRow>[] = useMemo(
    () => [
      {
        key: 'installmentNo',
        header: 'Cicilan',
        width: pixel(80),
        renderCell: (i) => <Text type="body">#{i.installmentNo}</Text>,
      },
      {
        key: 'dueDate',
        header: 'Jatuh Tempo',
        width: pixel(120),
        renderCell: (i) => (
          <Text type="body">{new Date(i.dueDate).toLocaleDateString('id-ID')}</Text>
        ),
      },
      {
        key: 'principalAmount',
        header: 'Pokok',
        width: pixel(110),
        renderCell: (i) => formatRp(i.principalAmount),
      },
      {
        key: 'interestAmount',
        header: 'Biaya Admin',
        width: pixel(110),
        renderCell: (i) => formatRp(i.interestAmount),
      },
      {
        key: 'totalAmount',
        header: 'Total Angsuran',
        width: pixel(120),
        renderCell: (i) => formatRp(Number(i.principalAmount || 0) + Number(i.interestAmount || 0)),
      },
      {
        key: 'paidAmount',
        header: 'Sudah Bayar',
        width: pixel(120),
        renderCell: (i) => formatRp(i.paidAmount || 0),
      },
      {
        key: 'status',
        header: 'Status',
        width: pixel(100),
        renderCell: (i) => (
          <StatusBadge status={i.status} />
        ),
      },
    ],
    []
  );

  const paymentCols: TableColumn<PaymentRow>[] = useMemo(
    () => [
      {
        key: 'paymentDate',
        header: 'Tanggal Bayar',
        width: pixel(160),
        renderCell: (p) => (
          <Text type="body">
            {p.paymentDate
              ? new Date(p.paymentDate).toLocaleDateString('id-ID', {
                  day: '2-digit',
                  month: 'long',
                  year: 'numeric',
                })
              : '—'}
          </Text>
        ),
      },
      {
        key: 'amount',
        header: 'Jumlah Bayar',
        width: pixel(160),
        renderCell: (p) => (
          <Text type="body" weight="semibold" style={{ color: 'var(--color-text-success)' }}>
            {formatRp(p.amount)}
          </Text>
        ),
      },
      {
        key: 'method',
        header: 'Metode Pembayaran',
        width: pixel(140),
        renderCell: (p) => <StatusBadge status={p.method || 'Transfer'} />,
      },
    ],
    []
  );

  const loanCols: TableColumn<PortalLoan>[] = [
    {
      key: 'createdAt',
      header: 'Tgl Pengajuan',
      width: pixel(120),
      renderCell: (i) => new Date(i.createdAt).toLocaleDateString('id-ID'),
    },
    { key: 'purpose', header: 'Keperluan', width: proportional(1) },
    {
      key: 'amount',
      header: 'Pokok',
      width: pixel(120),
      renderCell: (i) => formatRp(i.amount),
    },
    {
      key: 'status',
      header: 'Status',
      width: pixel(140),
      renderCell: (i) => {
        return (
          <VStack gap={1}>
            <StatusBadge status={i.status} />
            {i.status === 'Menunggu Pencairan' && (
              <VStack gap={0}>
                <Text
                  type="supporting"
                  style={{ color: 'var(--color-text-info)', fontSize: 11, wordBreak: 'break-word', maxWidth: 180 }}
                >
                  Pengajuan pinjaman Anda telah disetujui dan sedang dalam proses tanda tangan dokumen &amp; pencairan dana oleh bendahara.
                </Text>
                {i.approvalNotes && (
                  <Text
                    type="supporting"
                    color="secondary"
                    style={{ fontSize: 11, wordBreak: 'break-word', maxWidth: 180 }}
                  >
                    Catatan: {i.approvalNotes}
                  </Text>
                )}
              </VStack>
            )}
            {i.status === 'Ditolak' && i.rejectionReason && (
              <Text
                type="supporting"
                style={{ color: 'var(--color-text-critical)', fontSize: 11, wordBreak: 'break-word', maxWidth: 160 }}
              >
                Alasan: {i.rejectionReason}
              </Text>
            )}
          </VStack>
        );
      },
    },
    {
      key: 'attachment',
      header: 'Lampiran',
      width: pixel(180),
      renderCell: (i) => {
        const count = Number(i.attachmentCount ?? (i.attachmentUrl ? 1 : 0));
        return (
          <HStack gap={1} vAlign="center" wrap="wrap">
            {count > 0 ? (
              <Button
                label={`📎 ${count > 1 ? `${count} Berkas` : 'Buka'}`}
                size="sm"
                variant="secondary"
                onClick={() => setAttachmentsModalLoan(i)}
              />
            ) : (
              <Text type="supporting" color="secondary">—</Text>
            )}
            {i.status === 'Menunggu' && (
              <Button
                label="📎 Tambah Dokumen"
                size="sm"
                variant="ghost"
                onClick={() => setAttachmentsModalLoan(i)}
              />
            )}
          </HStack>
        );
      },
    },
    {
      key: 'actions',
      header: 'Aksi',
      width: pixel(120),
      renderCell: (i) =>
        i.status === 'Disetujui' || i.status === 'Lunas' ? (
          <Button
            label={selectedLoan?.id === i.id ? 'Tutup' : 'Jadwal'}
            size="sm"
            variant={selectedLoan?.id === i.id ? 'secondary' : 'primary'}
            onClick={() => {
              if (selectedLoan?.id === i.id) {
                setSelectedLoan(null);
                setSchedule([]);
              } else {
                loadSchedule(i);
              }
            }}
          />
        ) : (
          <Text type="supporting" color="secondary">—</Text>
        ),
    },
  ];

  if (loans.length === 0) {
    return <Text type="supporting">Belum ada pinjaman</Text>;
  }

  return (
    <VStack gap={4}>
      <Table data={loans} columns={loanCols} idKey="id" density="balanced" />

      {selectedLoan && (
        <VStack gap={4}>
          <LoanSummaryHeader
            loan={selectedLoan}
            remainingOnSchedule={remainingOnSchedule}
          />

          {/* Simulasi Pelunasan Dipercepat untuk pinjaman aktif */}
          {(selectedLoan.status === 'Disetujui' || selectedLoan.status === 'Macet') &&
            !selectedLoan.earlySettledAt && (
              <EarlySettlementSimulationCard
                loanId={selectedLoan.id}
                loanPurpose={selectedLoan.purpose}
                portalToken={portalToken}
                coopBank={coopBank}
                memberName={memberName}
                onReloadLoans={onReloadLoans}
              />
            )}

          {/* Riwayat Pembayaran Masuk */}
          <VStack gap={2}>
            <HStack justify="between" vAlign="center">
              <Heading level={5}>Riwayat Pembayaran Masuk</Heading>
              {payments.length > 0 && (
                <Text type="supporting" color="secondary">
                  {payments.length} kali pembayaran (Total: {formatRp(payments.reduce((s, p) => s + Number(p.amount || 0), 0))})
                </Text>
              )}
            </HStack>
            {paymentsLoading ? (
              <Spinner size="md" />
            ) : payments.length > 0 ? (
              <Table data={payments} columns={paymentCols} idKey="id" density="balanced" />
            ) : (
              <Text type="supporting" color="secondary">
                Belum ada riwayat pembayaran yang tercatat.
              </Text>
            )}
          </VStack>

          {/* Jadwal Angsuran */}
          <VStack gap={2}>
            <Heading level={5}>Jadwal Angsuran</Heading>
            {scheduleLoading ? (
              <Spinner size="md" />
            ) : schedule.length > 0 ? (
              <Table data={schedule} columns={scheduleCols} idKey="id" density="balanced" />
            ) : (
              <Text type="supporting">
                Jadwal angsuran belum tersedia (pinjaman mungkin belum disetujui).
              </Text>
            )}
          </VStack>
        </VStack>
      )}

      <LoanAttachmentsModal
        isOpen={attachmentsModalLoan !== null}
        onClose={() => setAttachmentsModalLoan(null)}
        loan={attachmentsModalLoan}
        portalToken={portalToken || getPortalToken()}
        onUpdate={onReloadLoans}
      />
    </VStack>
  );
};
