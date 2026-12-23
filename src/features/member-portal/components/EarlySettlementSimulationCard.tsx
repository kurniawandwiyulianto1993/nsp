import { getPortalToken } from '../services/portalApi';
import React, { useState, useEffect } from 'react';
import { VStack, HStack } from '@astryxdesign/core/Stack';
import { Heading, Text } from '@astryxdesign/core/Text';
import { Button } from '@astryxdesign/core/Button';
import { Spinner } from '@astryxdesign/core/Spinner';
import { formatRp } from '../../../utils/format';
import { EarlySettlementRequestModal } from './EarlySettlementRequestModal';
import type { MemberProfile } from '../types';
import type { EarlySettlementQuote, EarlySettlementRequestRow } from '@shared/types';
import { semanticColors } from '../../../design/tokens';
import { portalApi } from '../services/portalApi';

interface EarlySettlementSimulationCardProps {
  loanId: string;
  loanPurpose?: string;
  portalToken?: string | null;
  coopBank?: MemberProfile['coopBank'];
  memberName?: string;
  onReloadLoans?: () => void;
}

export const EarlySettlementSimulationCard: React.FC<EarlySettlementSimulationCardProps> = ({
  loanId,
  loanPurpose,
  portalToken,
  coopBank,
  memberName,
  onReloadLoans,
}) => {
  const [quote, setQuote] = useState<EarlySettlementQuote | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [requests, setRequests] = useState<EarlySettlementRequestRow[]>([]);
  const [showRequestModal, setShowRequestModal] = useState(false);
  const [refreshTick, setRefreshTick] = useState(0);

  useEffect(() => {
    let mounted = true;
    const fetchQuoteAndRequests = async () => {
      setLoading(true);
      setError(null);
      try {
        const token =
          portalToken ||
          getPortalToken();

        const [quoteJson, reqJson] = await Promise.all([
          portalApi.get<EarlySettlementQuote>(
            `/api/v1/portal/loans/${loanId}/early-settlement-quote`,
            { token, credentials: 'omit' }
          ),
          portalApi
            .get<EarlySettlementRequestRow[]>(
              `/api/v1/portal/loans/early-settlement-requests?loanId=${encodeURIComponent(loanId)}`,
              { token, credentials: 'omit' }
            )
            .catch(() => ({ success: false as const, data: undefined })),
        ]);

        if (mounted) {
          if (quoteJson.success && quoteJson.data) {
            setQuote(quoteJson.data);
          } else {
            setError(quoteJson.message || 'Gagal memuat simulasi pelunasan');
          }
          if (reqJson.success && Array.isArray(reqJson.data)) {
            setRequests(reqJson.data);
          }
        }
      } catch (err: unknown) {
        if (mounted) {
          setError(
            err instanceof Error ? err.message : 'Gagal memuat simulasi pelunasan'
          );
        }
      } finally {
        if (mounted) setLoading(false);
      }
    };

    fetchQuoteAndRequests();
    return () => {
      mounted = false;
    };
  }, [loanId, portalToken, refreshTick]);

  const pendingRequest = requests.find((r) => r.status === 'Menunggu');
  const latestRejected = !pendingRequest
    ? requests.find((r) => r.status === 'Ditolak')
    : undefined;

  return (
    <VStack
      gap={3}
      style={{
        padding: '16px',
        borderRadius: '8px',
        border: '1px solid var(--color-border-primary)',
        backgroundColor: 'var(--color-background-secondary)',
      }}
    >
      <HStack justify="between" vAlign="center" wrap="wrap" gap={2}>
        <VStack gap={0}>
          <Heading level={5}>Simulasi Pelunasan Dipercepat</Heading>
          <Text type="supporting" color="secondary" size="sm">
            Estimasi pelunasan sisa pokok dengan penghapusan bunga sisa tenor yang belum berjalan.
          </Text>
        </VStack>
      </HStack>

      {loading ? (
        <HStack gap={2} vAlign="center" style={{ padding: '8px 0' }}>
          <Spinner size="sm" />
          <Text type="supporting" color="secondary">Menghitung simulasi pelunasan...</Text>
        </HStack>
      ) : error ? (
        <Text type="supporting" style={{ color: 'var(--color-text-critical)' }}>
          {error}
        </Text>
      ) : quote ? (
        <VStack gap={2}>
          <HStack justify="between" style={{ width: '100%' }}>
            <Text type="supporting" color="secondary">Sisa Pokok</Text>
            <Text type="body" weight="semibold">{formatRp(quote.remainingPrincipal)}</Text>
          </HStack>
          <HStack justify="between" style={{ width: '100%' }}>
            <Text type="supporting" color="secondary">Bunga Berjalan (Periode Aktif)</Text>
            <Text type="body" weight="semibold">{formatRp(quote.payableInterest)}</Text>
          </HStack>
          {quote.lateFeeAmount > 0 && (
            <HStack justify="between" style={{ width: '100%' }}>
              <Text type="supporting" style={{ color: 'var(--color-text-critical)' }}>Denda Keterlambatan</Text>
              <Text type="body" weight="semibold" style={{ color: 'var(--color-text-critical)' }}>
                {formatRp(quote.lateFeeAmount)}
              </Text>
            </HStack>
          )}
          {quote.penaltyAmount > 0 && (
            <HStack justify="between" style={{ width: '100%' }}>
              <Text type="supporting" color="secondary">Penalti Pelunasan ({quote.penaltyPercent}%)</Text>
              <Text type="body" weight="semibold">{formatRp(quote.penaltyAmount)}</Text>
            </HStack>
          )}

          {/* Waived Interest Saving Badge */}
          <div
            style={{
              padding: '8px 12px',
              borderRadius: '6px',
              backgroundColor: semanticColors.bgSuccessSubtle,
              border: `1px solid ${semanticColors.borderSuccess}`,
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
            }}
          >
            <Text type="supporting" weight="bold" style={{ color: semanticColors.textSuccess }}>
              Hemat Bunga (Dihapuskan):
            </Text>
            <Text type="body" weight="bold" style={{ color: semanticColors.textSuccess }}>
              - {formatRp(quote.waivedInterestAmount)}
            </Text>
          </div>

          <div style={{ height: '1px', backgroundColor: 'var(--color-border-primary)', margin: '2px 0' }} />

          <HStack justify="between" style={{ width: '100%' }}>
            <Text type="body" weight="bold">Total Estimasi Pelunasan</Text>
            <Text type="body" weight="bold" color="accent" style={{ fontSize: '16px' }}>
              {formatRp(quote.totalPayoffAmount)}
            </Text>
          </HStack>

          {pendingRequest ? (
            <div
              style={{
                marginTop: '6px',
                padding: '10px 14px',
                borderRadius: '6px',
                backgroundColor: semanticColors.bgWarningSubtle,
                border: `1px solid ${semanticColors.borderWarning}`,
              }}
            >
              <VStack gap={1}>
                <Text type="supporting" weight="bold" style={{ color: semanticColors.textWarning }}>
                  ⏳ Pengajuan Pelunasan Dipercepat Menunggu Verifikasi Bendahara
                </Text>
                <Text type="supporting" size="sm" color="secondary">
                  Tanggal transfer: {pendingRequest.transferDate} • Nominal diajukan:{' '}
                  <strong>{formatRp(pendingRequest.quotedAmount)}</strong>
                </Text>
              </VStack>
            </div>
          ) : (
            <VStack gap={2} style={{ marginTop: '6px' }}>
              {latestRejected && (
                <div
                  style={{
                    padding: '10px 14px',
                    borderRadius: '6px',
                    backgroundColor: semanticColors.bgCriticalSubtle,
                    border: `1px solid ${semanticColors.borderCritical}`,
                  }}
                >
                  <VStack gap={1}>
                    <Text type="supporting" weight="bold" style={{ color: 'var(--color-text-error)' }}>
                      ❌ Pengajuan Sebelumnya Ditolak
                    </Text>
                    <Text type="supporting" size="sm" style={{ color: 'var(--color-text-error)' }}>
                      Alasan: {latestRejected.rejectionReason || '-'}
                    </Text>
                  </VStack>
                </div>
              )}

              <HStack justify="end" style={{ width: '100%' }}>
                <Button
                  label={
                    latestRejected
                      ? 'Ajukan Ulang Pelunasan Dipercepat'
                      : 'Ajukan Pelunasan Dipercepat'
                  }
                  size="sm"
                  variant="primary"
                  onClick={() => setShowRequestModal(true)}
                />
              </HStack>
            </VStack>
          )}
        </VStack>
      ) : null}

      <EarlySettlementRequestModal
        isOpen={showRequestModal}
        onClose={() => setShowRequestModal(false)}
        loanId={loanId}
        loanPurpose={loanPurpose}
        portalToken={
          portalToken ||
          getPortalToken()
        }
        coopBank={coopBank}
        initialSenderName={memberName}
        onSuccess={() => {
          setRefreshTick((t) => t + 1);
          onReloadLoans?.();
        }}
      />
    </VStack>
  );
};
