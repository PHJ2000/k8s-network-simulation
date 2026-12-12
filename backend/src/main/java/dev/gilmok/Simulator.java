package dev.gilmok;

import static dev.gilmok.Scenario.*;

import java.util.ArrayList;
import java.util.List;

/** Pure simulation. No clock, host interface, or network traffic is used. */
public final class Simulator {
    public static final String VERSION = "gilmok/1";

    public Outcome compare(Scenario s) {
        int[][] demand = Demand.series(s);
        List<Outcome.Run> runs = new ArrayList<>();
        for (var strategy : Outcome.Strategy.values()) {
            runs.add(run(s, strategy, demand));
        }
        return new Outcome(VERSION, s, List.copyOf(runs));
    }

    private Outcome.Run run(Scenario s, Outcome.Strategy strategy, int[][] demand) {
        Link a = new Link(s.capacityA(), s.bufferMs());
        Link b = new Link(s.capacityB(), s.bufferMs());
        Accounting totals = new Accounting(demand.length);
        List<Outcome.Second> timeline = new ArrayList<>(s.seconds());
        long droppedSeconds = 0;
        int peak = 0;
        for (int second = 0; second < s.seconds(); second++) {
            int capA = Demand.capacity(s, 0, second);
            int capB = Demand.capacity(s, 1, second);
            int[] incoming = new int[GROUPS];
            int[] routed = new int[GROUPS];
            for (int j = 0; j < TICKS; j++) {
                int tick = second * TICKS + j;
                int[] load = demand[tick];
                int count = Routing.sum(load);
                int[] left =
                        switch (strategy) {
                            case FIXED -> new int[] {load[0], load[1], 0, 0};
                            case RATIO ->
                                    Routing.share(
                                            load,
                                            Routing.proportional(
                                                    count, s.capacityA(), s.capacityB()),
                                            tick);
                            case ADAPTIVE ->
                                    Routing.share(
                                            load, Routing.adaptive(count, capA, capB, a, b), tick);
                        };
                for (int g = 0; g < GROUPS; g++) {
                    totals.demand[g] += load[g];
                    incoming[g] += load[g];
                    routed[g] += left[g];
                }
                a.advance(tick, left, capA, totals);
                b.advance(tick, Routing.minus(load, left), capB, totals);
                peak = Math.max(peak, a.queued + b.queued);
            }
            var first = a.snapshot();
            var secondRoute = b.snapshot();
            if (first.dropped() + secondRoute.dropped() > 0) droppedSeconds++;
            timeline.add(new Outcome.Second(second, incoming, routed, first, secondRoute));
        }
        int[] backlog = new int[GROUPS];
        a.appendRemainder(backlog);
        b.appendRemainder(backlog);
        return totals.finish(strategy, timeline, droppedSeconds, peak, backlog);
    }
}
