package com.javanix.skill.tree.sample;

import com.javanix.portal.identity.UserCreatedEvent;
import com.javanix.skill.settings.SettingsService;
import com.javanix.skill.tree.edge.TreeService;
import com.javanix.skill.tree.item.ItemService;
import com.javanix.skill.tree.item.Status;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;

/**
 * Gives a new user the root and a sample tree in English. Synchronous on purpose: it runs in the sign-up
 * transaction. Everything goes through the services the API uses, so the sample obeys every rule by construction.
 * Dates are relative to the sign-up day in the user's zone; titles are English whatever the sign-up language and ordinary data from then on.
 */
@Component
class SampleTreeListener {

    private final ItemService items;
    private final TreeService tree;
    private final SettingsService settings;

    SampleTreeListener(ItemService items, TreeService tree, SettingsService settings) {
        this.items = items;
        this.tree = tree;
        this.settings = settings;
    }

    @EventListener
    void on(UserCreatedEvent event) {
        var user = event.userId();
        var sample = new Builder(user, settings.today(user));
        var root = items.createRoot(user, "Root");

        var sport = sample.branch(root, "Sport", "green");
        var aikido = sample.group(sport, "Aikido");
        var dan1 = sample.done(aikido, "1 dan", 120, 90);
        var dan2 = sample.done(aikido, "2 dan", 90, 40, dan1);
        var dan3 = sample.active(aikido, "3 dan", 40, dan2);
        sample.todo(aikido, "4 dan", dan3);
        var running = sample.group(sport, "Running");
        var km5 = sample.done(running, "5 km", 60, 50);
        var km10 = sample.active(running, "10 km", 20, km5);
        var km21 = sample.todo(running, "21 km", km10);
        sample.todo(running, "42 km", km21);

        var soft = sample.branch(root, "Soft skills", "blue");
        var languages = sample.group(soft, "Languages");
        var english = sample.group(languages, "English");
        var b1 = sample.done(english, "B1", 200, 100);
        var b2 = sample.active(english, "B2", 100, b1);
        sample.todo(english, "C1", b2);
        sample.active(sample.group(languages, "Spanish"), "A1", 10);
        sample.todo(soft, "Diction");

        var certifications = sample.branch(root, "Certifications", "amber");
        var cloud = sample.group(certifications, "Cloud");
        var foundations = sample.done(cloud, "Foundations", 30, 10);
        var associate = sample.active(cloud, "Associate", 5, foundations);
        sample.todo(cloud, "Professional", associate);

        var projects = sample.branch(root, "Projects", "purple");
        var plan = sample.done(projects, "Plan a side project", 14, 7);
        sample.active(projects, "Build a prototype", 7, plan);
        // tried and dropped: the one archived node, a leaf because nothing may depend on an archived node
        sample.archived(projects, "Old idea", 40, 20);
    }

    /** One user's sample under construction; the day counts are days before the sign-up day. */
    private final class Builder {

        private final UUID user;
        private final LocalDate today;

        Builder(UUID user, LocalDate today) {
            this.user = user;
            this.today = today;
        }

        UUID branch(UUID parent, String title, String color) {
            return items.createGroup(user, UUID.randomUUID(), parent, title, color).item().id();
        }

        UUID group(UUID parent, String title) {
            return branch(parent, title, null);
        }

        UUID todo(UUID parent, String title, UUID... predecessors) {
            var id = UUID.randomUUID();
            tree.createNode(user, id, parent, title, null, null, List.of(predecessors));
            return id;
        }

        UUID active(UUID parent, String title, int startedAgo, UUID... predecessors) {
            var id = todo(parent, title, predecessors);
            move(id, Status.ACTIVE, startedAgo);
            return id;
        }

        UUID done(UUID parent, String title, int startedAgo, int doneAgo, UUID... predecessors) {
            var id = active(parent, title, startedAgo, predecessors);
            move(id, Status.DONE, doneAgo);
            return id;
        }

        UUID archived(UUID parent, String title, int startedAgo, int archivedAgo) {
            var id = active(parent, title, startedAgo);
            move(id, Status.ARCHIVED, archivedAgo);
            return id;
        }

        private void move(UUID id, Status to, int daysAgo) {
            tree.transition(user, id, to, today.minusDays(daysAgo));
        }
    }
}
