package dev.gilmok;

import static dev.gilmok.Scenario.*;

import java.util.ArrayList;
import java.util.List;

final class Accounting {
    final long[] demand = new long[GROUPS];
    final long[] served = new long[GROUPS];
    final long[] discarded = new long[GROUPS];
    private final long[][] waits;
    private final long[] all;
    private long waitSum;
    private int maxWait;
    private final int[] groupMax = new int[GROUPS];

    Accounting(int steps) {
        waits = new long[GROUPS][steps + 1];
        all = new long[steps + 1];
    }

    void accepted(int[] items, int age) {
        for (int i = 0; i < GROUPS; i++) {
            int count = items[i];
            if (count == 0) continue;
            served[i] += count;
            waits[i][age] += count;
            all[age] += count;
            waitSum += (long) age * TICK_MS * count;
            maxWait = Math.max(maxWait, age * TICK_MS);
            groupMax[i] = Math.max(groupMax[i], age * TICK_MS);
        }
    }

    static Integer percentile(long[] histogram, long count) {
        if (count == 0) return null;
        long target = (count * 95 + 99) / 100;
        for (int i = 0; i < histogram.length; i++) {
            target -= histogram[i];
            if (target <= 0) return i * TICK_MS;
        }
        throw new IllegalStateException("대기 시간 표본 불일치");
    }

    Outcome.Run finish(
            Outcome.Strategy strategy,
            List<Outcome.Second> timeline,
            long droppedSeconds,
            int peak,
            int[] backlog) {
        List<Outcome.Group> groups = new ArrayList<>();
        long total = 0;
        long done = 0;
        long lost = 0;
        long queued = 0;
        for (int i = 0; i < GROUPS; i++) {
            if (demand[i] != served[i] + discarded[i] + backlog[i]) {
                throw new IllegalStateException("그룹 집계 불일치");
            }
            groups.add(
                    new Outcome.Group(
                            i,
                            demand[i],
                            served[i],
                            discarded[i],
                            backlog[i],
                            percentile(waits[i], served[i]),
                            served[i] == 0 ? null : groupMax[i]));
            total += demand[i];
            done += served[i];
            lost += discarded[i];
            queued += backlog[i];
        }
        var summary =
                new Outcome.Totals(
                        total,
                        done,
                        lost,
                        queued,
                        waitSum,
                        percentile(all, done),
                        droppedSeconds,
                        peak,
                        done == 0 ? null : maxWait);
        return new Outcome.Run(strategy, summary, List.copyOf(groups), List.copyOf(timeline));
    }
}
