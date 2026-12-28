import { useEffect, useState } from "react";
import { ConfidentialityFooter } from "./components/ConfidentialityFooter.tsx";
import { ExecutionTicket } from "./components/ExecutionTicket.tsx";
import { ReadinessStrip } from "./components/ReadinessStrip.tsx";
import { TopBar } from "./components/TopBar.tsx";
import { YieldLadderAndResults } from "./components/YieldLadderAndResults.tsx";
import { useDeskOverview, useUserDeskState } from "./hooks/useDeskData.ts";

export function App() {
  const overview = useDeskOverview();
  const offerings = overview.data?.offerings ?? [];

  const [selectedSeriesId, setSelectedSeriesId] = useState<bigint | null>(null);
  const [selectedTick, setSelectedTick] = useState<number>(4);

  useEffect(() => {
    if (selectedSeriesId === null && offerings.length > 0) {
      // Default to newest Open offering (Series #2), falling back to latest series.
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

  return (
    <div className="min-h-screen flex flex-col bg-[#FAF9F6] text-[#0F172A]">
      <TopBar />

      <ReadinessStrip
        activeOffering={activeOffering}
        usdcMockBalance={userState.data?.usdcMockBalance}
        cUsdBalanceHandle={userState.data?.cUsdBalanceHandle}
        isSettlementOperator={userState.data?.isSettlementOperator}
        seriesState={userState.data?.seriesState}
        onRefresh={handleRefresh}
      />

      <main className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-5">
        {overview.isError && (
          <div className="mb-4 border border-[#FECACA] bg-[#FEF2F2] px-4 py-2.5 text-xs font-mono text-[#991B1B]">
            RPC Read Warning: {overview.error instanceof Error ? overview.error.message : "Failed to load on-chain data."}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left Pane (60% -> 7/12 on lg) */}
          <div className="lg:col-span-7">
            <YieldLadderAndResults
              offerings={offerings}
              activeOffering={activeOffering}
              selectedTick={selectedTick}
              onSelectSeries={(id) => setSelectedSeriesId(id)}
              onSelectTick={setSelectedTick}
              isLoading={overview.isLoading}
            />
          </div>

          {/* Right Pane (40% -> 5/12 on lg) */}
          <div className="lg:col-span-5 lg:sticky lg:top-4">
            <ExecutionTicket
              activeOffering={activeOffering}
              deskOwner={overview.data?.owner}
              repoPositions={overview.data?.repoPositions ?? []}
              seriesState={userState.data?.seriesState}
              selectedTick={selectedTick}
              onSelectTick={setSelectedTick}
              onRefresh={handleRefresh}
              onSelectSeries={(id) => setSelectedSeriesId(id)}
            />
          </div>
        </div>
      </main>

      <ConfidentialityFooter />
    </div>
  );
}
export default App;
