package dev.gilmok;

import java.util.List;

/** Counts are integral frames. A second contains ten decisions of 100ms each. */
public record Outcome(String version, Scenario scenario, List<Run> runs) {
    public enum Strategy {
        FIXED,
        RATIO,
        ADAPTIVE
    }

    public record Totals(
            long offered,
            long delivered,
            long dropped,
            long queued,
            long weightedWaitMs,
            Integer p95Ms,
            long droppedSeconds,
            int peakQueue,
            Integer maxWaitMs) {}

    public record Route(
            int capacity, int offered, int delivered, int dropped, int queued, int freeSlots) {}

    public record Second(int second, int[] demand, int[] toA, Route a, Route b) {}

    public record Group(
            int number,
            long offered,
            long delivered,
            long dropped,
            long queued,
            Integer p95Ms,
            Integer maxWaitMs) {}

    public record Run(
            Strategy strategy, Totals summary, List<Group> groups, List<Second> timeline) {}
}
