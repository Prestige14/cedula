import { useEffect, useMemo, useState } from "react";
import { AuditAndIssuerView } from "./components/AuditAndIssuerView.tsx";
import { ConfidentialityFooter } from "./components/ConfidentialityFooter.tsx";
import { ExecutionTicket } from "./components/ExecutionTicket.tsx";
import { ReadinessStrip } from "./components/ReadinessStrip.tsx";
import { RepoDeskView } from "./components/RepoDeskView.tsx";
import { TopBar, type WorkspaceTab } from "./components/TopBar.tsx";
import { YieldLadderAndResults } from "./components/YieldLadderAndResults.tsx";
import { useDeskOverview, useUserDeskState } from "./hooks/useDeskData.ts";
import { useDeskReadiness } from "./hooks/useDeskReadiness.ts";

export function App() {
  const overview = useDeskOverview();
  const offerings = overview.data?.offerings ?? [];
  const repoPositions = overview.data?.repoPositions ?? [];

  const [workspace, setWorkspace] = useState<WorkspaceTab>("auctions");
  const [selectedSeriesId, setSelectedSeriesId] = useState<bigint | null>(null);
  const [selectedTick, setSelectedTick] = useState<number>(4);
  const [setupExpanded, setSetupExpanded] = useState<boolean>(true);
  const [userToggledSetup, setUserToggledSetup] = useState<boolean>(false);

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

  // Auto-collapse setup bar once all 4 steps are complete (unless user manually toggled it).
  useEffect(() => {
    if (!userToggledSetup && readiness.completedSteps === 4) {
      setSetupExpanded(false);
    }
  }, [readiness.completedSteps, userToggledSetup]);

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
    // When entering Overnight Repo, default to a Finalized series if the active one is still Open.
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
        openSeriesCount={openSeriesCount}
        activeRepoCount={activeRepoCount}
        readiness={readiness}
        setupExpanded={setupExpanded}
        onToggleSetup={() => {
          setUserToggledSetup(true);
          setSetupExpanded((prev) => !prev);
        }}
      />

      <ReadinessStrip
        activeOffering={activeOffering}
        readiness={readiness}
        expanded={setupExpanded}
        onCollapse={() => {
          setUserToggledSetup(true);
          setSetupExpanded(false);
        }}
      />

      <main className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-5">
        {overview.isError && (
          <div className="mb-4 rounded-[4px] border border-[#FECACA] bg-[#FEF2F2] px-4 py-2.5 text-xs font-mono text-[#991B1B]">
            RPC Read Warning:{" "}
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
            onRefresh={handleRefresh}
          />
        )}
      </main>

      <ConfidentialityFooter />
    </div>
  );
}
export default App;
