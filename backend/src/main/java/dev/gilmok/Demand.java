package dev.gilmok;

import static dev.gilmok.Scenario.*;

import java.util.Random;

/** A seeded, reproducible source trace generated once and shared by every policy. */
final class Demand {
    private Demand() {}

    static int[][] series(Scenario s) {
        int[][] counts = new int[s.seconds() * TICKS][GROUPS];
        long[] carry = new long[GROUPS];
        Random random = new Random(s.seed());
        // One frame per 100 kb/s per tick. Two integer percentage multipliers.
        long divisor = (FRAME_BITS * TICKS / 1000L) * 100 * 100;
        for (int tick = 0; tick < counts.length; tick++) {
            int second = tick / TICKS;
            for (int g = 0; g < GROUPS; g++) {
                var source = s.sources().get(g);
                boolean burst =
                        second >= s.burstFrom()
                                && second < s.burstUntil()
                                && (g == s.burstSource() || s.burstSource() == ALL);
                int variation = 96 + random.nextInt(9);
                long numerator =
                        (long) source.nodes()
                                        * source.kbps()
                                        * (burst ? s.burstPercent() : 100)
                                        * variation
                                + carry[g];
                counts[tick][g] = Math.toIntExact(numerator / divisor);
                carry[g] = numerator % divisor;
            }
        }
        return counts;
    }

    static int capacity(Scenario s, int link, int second) {
        int nominal = (link == 0 ? s.capacityA() : s.capacityB()) * 1_000_000 / FRAME_BITS / TICKS;
        if (link != s.affectedLink() || second < s.incidentFrom() || second >= s.incidentUntil()) {
            return nominal;
        }
        return nominal * s.remainingPercent() / 100;
    }
}
