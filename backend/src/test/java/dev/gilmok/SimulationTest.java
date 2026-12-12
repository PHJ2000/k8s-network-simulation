package dev.gilmok;

import static org.junit.jupiter.api.Assertions.*;

import org.junit.jupiter.api.Test;

import java.util.Arrays;
import java.util.List;
import java.util.Random;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

final class SimulationTest {
    private final Simulator engine = new Simulator();

    private static Scenario withSource(int count, int rate, int buffer, int remain) {
        var source = new Scenario.Source(count, rate);
        var off = new Scenario.Source(0, 0);
        return new Scenario(
                30,
                1,
                List.of(source, off, off, off),
                10,
                10,
                buffer,
                4,
                0,
                30,
                100,
                0,
                0,
                30,
                remain);
    }

    @Test
    void reproducibleExample() {
        var s = Scenario.example();
        var result = engine.compare(s);
        var totals = result.runs().stream().map(Outcome.Run::summary).toList();
        assertEquals(3, totals.size());
        assertEquals(
                List.of(267403L, 90710L, 69640L),
                totals.stream().map(Outcome.Totals::dropped).toList());
        assertEquals(1228922L, totals.get(2).offered());
        assertEquals(1000, totals.get(2).p95Ms());
        assertEquals(9500, totals.get(2).peakQueue());
        assertTrue(Arrays.deepEquals(Demand.series(s), Demand.series(s)));
        assertEquals(totals, engine.compare(s).runs().stream().map(Outcome.Run::summary).toList());
    }

    @Test
    void zeroDemandIsNotAnObservationOfLatency() {
        for (var run : engine.compare(withSource(1, 0, 2000, 100)).runs()) {
            var summary = run.summary();
            assertEquals(0, summary.offered());
            assertNull(summary.p95Ms());
            assertNull(summary.maxWaitMs());
            assertNull(run.groups().get(0).maxWaitMs());
        }
    }

    @Test
    void idleLinksAndFairDistribution() {
        var result = engine.compare(withSource(1, 500, 0, 100));
        for (var run : result.runs()) {
            assertEquals(run.summary().offered(), run.summary().delivered());
            assertEquals(0, run.summary().p95Ms());
            assertEquals(0, run.summary().queued());
            assertEquals(0, run.summary().droppedSeconds());
        }
    }

    @Test
    void outageDivertsNewFramesAndCountsUndeliveredBacklog() {
        var runs = engine.compare(withSource(10, 500, 500, 0)).runs();
        var fixed = runs.get(0).summary();
        assertEquals(500, fixed.queued());
        assertEquals(0, fixed.delivered());
        assertTrue(fixed.dropped() > 0);
        assertNull(fixed.p95Ms());
        var adaptive = runs.get(2);
        assertEquals(0, adaptive.summary().dropped());
        assertTrue(adaptive.timeline().stream().allMatch(t -> t.a().offered() == 0));
        assertEquals(fixed.offered(), adaptive.summary().delivered());
    }

    @Test
    void percentileAndWorstCanDiffer() {
        var accounting = new Accounting(100);
        accounting.demand[0] = 100;
        accounting.accepted(new int[] {95, 0, 0, 0}, 0);
        accounting.accepted(new int[] {5, 0, 0, 0}, 100);
        var stats =
                accounting.finish(Outcome.Strategy.RATIO, List.of(), 0, 0, new int[4]).summary();
        assertEquals(0, stats.p95Ms());
        assertEquals(10000, stats.maxWaitMs());
        assertEquals(50000, stats.weightedWaitMs());
        assertEquals(200, Accounting.percentile(new long[] {94, 0, 6}, 100));
    }

    @Test
    void FIFOByArrivalAndPartialService() {
        var link = new Link(1, 300);
        var ledger = new Accounting(40);
        link.advance(0, new int[] {30, 0, 0, 0}, 0, ledger);
        link.advance(1, new int[] {0, 20, 0, 0}, 10, ledger);
        assertEquals(30, link.queued);
        assertArrayEquals(new long[] {10, 0, 0, 0}, ledger.served);
        assertArrayEquals(new long[] {0, 10, 0, 0}, ledger.discarded);
        link.advance(2, new int[4], 24, ledger);
        assertArrayEquals(new long[] {30, 4, 0, 0}, ledger.served);
        assertEquals(6, link.queued);
    }

    @Test
    void zeroBufferDropsOnlyExcess() {
        var link = new Link(10, 0);
        var ledger = new Accounting(40);
        link.advance(0, new int[] {50, 100, 50, 0}, 100, ledger);
        var result = link.snapshot();
        assertEquals(100, result.delivered());
        assertEquals(100, result.dropped());
        assertEquals(0, result.queued());
        assertArrayEquals(new long[] {25, 50, 25, 0}, ledger.served);
    }

    @Test
    void apportionmentAlwaysConservesAndRotatesTies() {
        var random = new Random(48);
        for (int i = 0; i < 20_000; i++) {
            int[] batch = random.ints(4, 0, 155000).toArray();
            int total = Routing.sum(batch);
            int take = random.nextInt(total + 1);
            int[] split = Routing.share(batch, take, i);
            assertEquals(take, Routing.sum(split));
            for (int j = 0; j < batch.length; j++)
                assertTrue(split[j] >= 0 && split[j] <= batch[j]);
        }
        for (int i = 0; i < 4; i++) assertEquals(1, Routing.share(new int[] {2, 2, 2, 2}, 1, i)[i]);
    }

    @Test
    void capacityBoundariesAreEndExclusive() {
        Scenario s = Scenario.example();
        assertEquals(1000, Demand.capacity(s, 0, 35));
        assertEquals(500, Demand.capacity(s, 0, 36));
        assertEquals(500, Demand.capacity(s, 0, 64));
        assertEquals(1000, Demand.capacity(s, 0, 65));
        assertEquals(900, Demand.capacity(s, 1, 64));
    }

    @Test
    void extremeDemandDoesNotOverflow() {
        var hot = new Scenario.Source(256, 10000);
        var s =
                new Scenario(
                        300,
                        999999,
                        List.of(hot, hot, hot, hot),
                        1000,
                        1000,
                        2000,
                        4,
                        0,
                        300,
                        500,
                        0,
                        0,
                        300,
                        0);
        var result = engine.compare(s);
        assertTrue(result.runs().get(0).summary().offered() > 1_500_000_000L);
        checkAccounting(result);
    }

    @Test
    void randomizedPerSecondAndEndChecks() {
        var rng = new Random(883);
        for (int trial = 0; trial < 120; trial++) {
            var sources =
                    rng.ints(4, 1, 257)
                            .mapToObj(n -> new Scenario.Source(n, rng.nextInt(2400)))
                            .toList();
            var s =
                    new Scenario(
                            60,
                            trial + 1,
                            sources,
                            1 + rng.nextInt(1000),
                            1 + rng.nextInt(1000),
                            rng.nextInt(21) * 100,
                            rng.nextInt(5),
                            0,
                            35,
                            100 + rng.nextInt(401),
                            rng.nextInt(2),
                            18,
                            53,
                            rng.nextInt(101));
            checkAccounting(engine.compare(s));
        }
    }

    private void checkAccounting(Outcome run) {
        for (var policy : run.runs()) {
            int a = 0, b = 0;
            long sent = 0, lost = 0;
            assertEquals(run.scenario().seconds(), policy.timeline().size());
            for (var frame : policy.timeline()) {
                assertArrayEquals(
                        run.runs().get(0).timeline().get(frame.second()).demand(), frame.demand());
                var left = frame.a();
                var right = frame.b();
                assertEquals(Routing.sum(frame.toA()), left.offered());
                assertEquals(Routing.sum(frame.demand()), left.offered() + right.offered());
                assertEquals(a + left.offered(), left.delivered() + left.queued() + left.dropped());
                assertEquals(
                        b + right.offered(), right.delivered() + right.queued() + right.dropped());
                assertEquals(
                        run.scenario().capacityA() * run.scenario().bufferMs() / 10,
                        left.queued() + left.freeSlots());
                assertEquals(
                        run.scenario().capacityB() * run.scenario().bufferMs() / 10,
                        right.queued() + right.freeSlots());
                assertTrue(
                        left.delivered() <= left.capacity()
                                && right.delivered() <= right.capacity());
                assertTrue(left.freeSlots() >= 0 && right.freeSlots() >= 0);
                a = left.queued();
                b = right.queued();
                sent += left.delivered() + right.delivered();
                lost += left.dropped() + right.dropped();
            }
            var summary = policy.summary();
            assertEquals(summary.offered(), sent + lost + a + b);
            assertEquals(summary.queued(), a + b);
            assertEquals(summary.delivered(), sent);
            assertEquals(summary.dropped(), lost);
            for (var group : policy.groups()) {
                assertEquals(group.offered(), group.delivered() + group.dropped() + group.queued());
            }
        }
    }

    @Test
    void rejectInvalidConfigurations() {
        assertThrows(IllegalArgumentException.class, () -> withSource(0, 0, 0, 0));
        assertThrows(IllegalArgumentException.class, () -> withSource(257, 100, 0, 0));
        assertThrows(IllegalArgumentException.class, () -> withSource(7, 100, 25, 0));
        assertThrows(IllegalArgumentException.class, () -> withSource(7, 100, 0, 101));
        assertThrows(IllegalArgumentException.class, () -> withSource(7, -1, 0, 0));
    }

    @Test
    void concurrentComparisonsDoNotShareState() throws Exception {
        var pool = Executors.newFixedThreadPool(4);
        try {
            var tasks = new java.util.ArrayList<java.util.concurrent.Future<Outcome>>();
            for (int i = 0; i < 12; i++)
                tasks.add(pool.submit(() -> engine.compare(Scenario.example())));
            for (var t : tasks)
                assertEquals(69640, t.get(5, TimeUnit.SECONDS).runs().get(2).summary().dropped());
        } finally {
            pool.shutdownNow();
        }
    }
}
