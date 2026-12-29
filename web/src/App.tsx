import { useEffect, useMemo, useState } from "react";
import { CheckCircle2, ExternalLink, ShieldAlert, X } from "lucide-react";
import { AuditAndIssuerView } from "./components/AuditAndIssuerView.tsx";
import { ConfidentialityFooter } from "./components/ConfidentialityFooter.tsx";
import { ExecutionTicket } from "./components/ExecutionTicket.tsx";
import { IssuerModal } from "./components/IssuerModal.tsx";
import { RepoDeskView } from "./components/RepoDeskView.tsx";
import { TopBar, type WorkspaceTab } from "./components/TopBar.tsx";
import { YieldLadderAndResults } from "./components/YieldLadderAndResults.tsx";
import { useDeskOverview, useUserDeskState } from "./hooks/useDeskData.ts";
import { useDeskReadiness } from "./hooks/useDeskReadiness.ts";
import { bscScanTx } from "./lib/contracts.ts";

export function App() {
  const overview = useDeskOverview();
  const offerings = overview.data?.offerings ?? [];
  const repoPositions = overview.data?.repoPositions ?? [];

  const [workspace, setWorkspace] = useState<WorkspaceTab>("auctions");
  const [selectedSeriesId, setSelectedSeriesId] = useState<bigint | null>(null);
  const [selectedTick, setSelectedTick] = useState<number>(4);
  const [issuerModalOpen, setIssuerModalOpen] = useState(false);

  useEffect(() => {
    if (selectedSeriesId === null && offerings.length > 0) {
      const openOff = offerings.find((o) => o.phase === "Open");
      setSelectedSeriesId((openOff ?? offerings[0]).seriesId);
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

  const openSeriesCount = useMemo(
    () => offerings.filter((o) => o.phase === "Open").length,
    [offerings]
  );

  const activeRepoCount = useMemo(
    () =>
      readiness.address
        ? repoPositions.filter(
            (p) =>
              p.active &&
              p.borrower.toLowerCase() === readiness.address!.toLowerCase()
          ).length
        : 0,
    [readiness.address, repoPositions]
  );

  const handleSelectWorkspace = (next: WorkspaceTab) => {
    setWorkspace(next);
    if (next === "repo" && activeOffering && activeOffering.phase !== "Finalized") {
      const finalized = offerings.find((o) => o.phase === "Finalized");
      if (finalized) {
        setSelectedSeriesId(finalized.seriesId);
      }
    }
  };

  const handleOpenRepoForSeries = (seriesId: bigint) => {
    setSelectedSeriesId(seriesId);
    setWorkspace("repo");
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F6F5F1] text-[#0F172A]">
      <TopBar
        activeWorkspace={workspace}
        onSelectWorkspace={handleSelectWorkspace}
        activeOffering={activeOffering}
        deskOwner={overview.data?.owner}
        openSeriesCount={openSeriesCount}
        activeRepoCount={activeRepoCount}
        readiness={readiness}
        onOpenIssuerModal={() => setIssuerModalOpen(true)}
      />

      <main className="flex-1 max-w-[1400px] w-full mx-auto px-4 sm:px-6 py-5">
        {overview.isError && (
          <div className="mb-4 rounded-[6px] border border-[#FECACA] bg-[#FEF2F2] px-4 py-2.5 text-xs text-[#991B1B]">
            Network read error:{" "}
            {overview.error instanceof Error
              ? overview.error.message
              : "Failed to load on-chain data."}
          </div>
        )}

        {workspace === "auctions" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            <div className="lg:col-span-7">
              <YieldLadderAndResults
                offerings={offerings}
                activeOffering={activeOffering}
                selectedTick={selectedTick}
                onSelectSeries={(id) => setSelectedSeriesId(id)}
                onSelectTick={setSelectedTick}
                onOpenRepoForSeries={handleOpenRepoForSeries}
                isLoading={overview.isLoading}
              />
            </div>

            <div className="lg:col-span-5 lg:sticky lg:top-20">
              <ExecutionTicket
                activeOffering={activeOffering}
                deskOwner={overview.data?.owner}
                seriesState={userState.data?.seriesState}
                selectedTick={selectedTick}
                readiness={readiness}
                onSelectTick={setSelectedTick}
                onRefresh={handleRefresh}
                onOpenRepoForSeries={handleOpenRepoForSeries}
              />
            </div>
          </div>
        )}

        {workspace === "repo" && (
          <RepoDeskView
            offerings={offerings}
            activeOffering={activeOffering}
            repoPoolHandle={overview.data?.repoPoolHandle}
            repoPositions={repoPositions}
            readiness={readiness}
            onSelectSeries={(id) => setSelectedSeriesId(id)}
            onRefresh={handleRefresh}
          />
        )}

        {workspace === "audit" && (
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
          setWorkspace("auctions");
        }}
        onRefresh={handleRefresh}
      />

      {/* Non-layout-shifting floating toast for wallet / faucet / permit actions */}
      {(readiness.statusMsg || readiness.errorMsg) && (
        <div
          role="status"
          className={`fixed bottom-5 right-5 z-50 max-w-md rounded-[8px] px-4 py-3 shadow-lg border text-xs flex items-start gap-2.5 ${
            readiness.errorMsg
              ? "bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]"
              : "bg-white border-[#E4E5EA] text-[#0F172A]"
          }`}
        >
          {readiness.errorMsg ? (
            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-[#991B1B]" />
          ) : (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-[#065F46]" />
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
                className="inline-flex items-center gap-1 text-[#065F46] font-medium hover:underline"
              >
                View on BscScan
                <ExternalLink className="w-3 h-3" />
              </a>
            )}
          </div>
          <button
            type="button"
            onClick={readiness.clearFeedback}
            className="text-[#94A3B8] hover:text-[#0F172A] shrink-0"
            aria-label="Dismiss notification"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}

export default App;
