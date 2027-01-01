import { useEffect, useState } from "react";
import { CheckCircle2, ExternalLink, ShieldAlert, X } from "lucide-react";
import { AuditAndIssuerView } from "./components/AuditAndIssuerView.tsx";
import { ConfidentialityFooter } from "./components/ConfidentialityFooter.tsx";
import { ConvertModal } from "./components/ConvertModal.tsx";
import { ExecutionTicket } from "./components/ExecutionTicket.tsx";
import { IssuerModal } from "./components/IssuerModal.tsx";
import { TopBar, type WorkspaceTab } from "./components/TopBar.tsx";
import {
  type DetailTab,
  YieldLadderAndResults,
} from "./components/YieldLadderAndResults.tsx";
import { useDeskOverview, useUserDeskState } from "./hooks/useDeskData.ts";
import { useDeskReadiness } from "./hooks/useDeskReadiness.ts";
import { bscScanTx } from "./lib/contracts.ts";

export function App() {
  const overview = useDeskOverview();
  const offerings = overview.data?.offerings ?? [];
  const repoPositions = overview.data?.repoPositions ?? [];

  const [workspace, setWorkspace] = useState<WorkspaceTab>("offerings");
  const [selectedSeriesId, setSelectedSeriesId] = useState<bigint | null>(null);
  const [selectedTick, setSelectedTick] = useState<number>(9);
  const [detailTab, setDetailTab] = useState<DetailTab>("schedule");
  const [issuerModalOpen, setIssuerModalOpen] = useState(false);
  const [convertModalOpen, setConvertModalOpen] = useState(false);

  useEffect(() => {
    if (selectedSeriesId === null && offerings.length > 0) {
      const openOff = offerings.find((o) => o.phase === "Open");
      const chosen = openOff ?? offerings[0];
      setSelectedSeriesId(chosen.seriesId);
      setDetailTab(chosen.phase === "Finalized" ? "results" : "schedule");
    }
  }, [offerings, selectedSeriesId]);

  const activeOffering =
    offerings.find((o) => o.seriesId === selectedSeriesId) ?? offerings[0];

  const userState = useUserDeskState(activeOffering);

  const handleRefresh = () => {
    void overview.refetch();
    void userState.refetch();
  };

  const readiness = useDeskReadiness({
    activeOffering,
    usdcMockBalance: userState.data?.usdcMockBalance,
    cUsdBalanceHandle: userState.data?.cUsdBalanceHandle,
    isSettlementOperator: userState.data?.isSettlementOperator,
    seriesState: userState.data?.seriesState,
    onRefresh: handleRefresh,
  });

  const handleOpenFinancing = () => {
    setWorkspace("offerings");
    setDetailTab("financing");
    window.scrollTo({ top: 420, behavior: "smooth" });
  };

  return (
    <div className="min-h-screen flex flex-col bg-white text-[#0F172A]">
      <TopBar
        activeWorkspace={workspace}
        onSelectWorkspace={setWorkspace}
        activeOffering={activeOffering}
        deskOwner={overview.data?.owner}
        readiness={readiness}
        onOpenIssuerModal={() => setIssuerModalOpen(true)}
        onOpenConvertModal={() => setConvertModalOpen(true)}
      />

      <main className="flex-1 max-w-[1280px] w-full mx-auto px-5 sm:px-8 py-8">
        {overview.isError && (
          <div className="mb-6 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-sm text-[#991B1B] flex flex-wrap items-center justify-between gap-3">
            <span>
              Unable to reach BNB Smart Chain Testnet RPC. Check your connection or retry.
            </span>
            <button
              type="button"
              onClick={handleRefresh}
              className="rounded-md border border-[#FCA5A5] bg-white px-3 py-1 text-sm font-medium text-[#991B1B] hover:bg-[#FEE2E2] transition-colors shrink-0"
            >
              Retry
            </button>
          </div>
        )}

        {workspace === "offerings" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 xl:gap-12 items-start">
            <div className="lg:col-span-7">
              <YieldLadderAndResults
                offerings={offerings}
                activeOffering={activeOffering}
                selectedTick={selectedTick}
                detailTab={detailTab}
                onChangeDetailTab={setDetailTab}
                onSelectSeries={(id) => {
                  setSelectedSeriesId(id);
                  const next = offerings.find((o) => o.seriesId === id);
                  if (next) {
                    setDetailTab(
                      next.phase === "Finalized" ? "results" : "schedule"
                    );
                  }
                }}
                onSelectTick={setSelectedTick}
                repoPoolHandle={overview.data?.repoPoolHandle}
                repoPositions={repoPositions}
                readiness={readiness}
                onRefresh={handleRefresh}
                isLoading={overview.isLoading}
              />
            </div>

            <div className="lg:col-span-5 lg:sticky lg:top-24">
              <ExecutionTicket
                activeOffering={activeOffering}
                deskOwner={overview.data?.owner}
                seriesState={userState.data?.seriesState}
                selectedTick={selectedTick}
                readiness={readiness}
                onSelectTick={setSelectedTick}
                onRefresh={handleRefresh}
                onOpenFinancing={handleOpenFinancing}
              />
            </div>
          </div>
        )}

        {workspace === "compliance" && (
          <AuditAndIssuerView
            offerings={offerings}
            activeOffering={activeOffering}
            deskOwner={overview.data?.owner}
            readiness={readiness}
            onSelectSeries={(id) => setSelectedSeriesId(id)}
            onOpenIssuerModal={() => setIssuerModalOpen(true)}
          />
        )}
      </main>

      <ConfidentialityFooter />

      <IssuerModal
        open={issuerModalOpen}
        onClose={() => setIssuerModalOpen(false)}
        deskOwner={overview.data?.owner}
        readiness={readiness}
        onSelectSeries={(id) => {
          setSelectedSeriesId(id);
          setWorkspace("offerings");
          setDetailTab("schedule");
        }}
        onRefresh={handleRefresh}
      />

      <ConvertModal
        open={convertModalOpen}
        onClose={() => setConvertModalOpen(false)}
        readiness={readiness}
        onRefresh={handleRefresh}
      />

      {(readiness.statusMsg || readiness.errorMsg) && (
        <div
          role="status"
          className={`fixed bottom-5 right-5 z-50 max-w-md rounded-xl px-4 py-3.5 shadow-lg border text-sm flex items-start gap-2.5 ${
            readiness.errorMsg
              ? "bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]"
              : "bg-white border-[#E5E7EB] text-[#0F172A]"
          }`}
        >
          {readiness.errorMsg ? (
            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-[#991B1B]" />
          ) : (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-[#047857]" />
          )}
          <div className="min-w-0 flex-1 space-y-1">
            <p className="leading-snug break-words">
              {readiness.errorMsg || readiness.statusMsg}
            </p>
            {readiness.lastTxHash && (
              <a
                href={bscScanTx(readiness.lastTxHash)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-[#047857] font-medium hover:underline"
              >
                View transaction
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
          </div>
          <button
            type="button"
            onClick={readiness.clearFeedback}
            className="text-[#64748B] hover:text-[#0F172A] shrink-0"
            aria-label="Dismiss notification"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
}
