package com.javanix.skill.tree.web;

import com.javanix.skill.api.TreeApi;
import com.javanix.skill.api.model.CreateGroupRequest;
import com.javanix.skill.api.model.CreateNodeRequest;
import com.javanix.skill.api.model.DeleteItemsRequest;
import com.javanix.skill.api.model.Edge;
import com.javanix.skill.api.model.TransitionRequest;
import com.javanix.skill.api.model.Tree;
import com.javanix.skill.api.model.TreeItem;
import com.javanix.skill.api.model.UpdateGroupRequest;
import com.javanix.skill.api.model.UpdateNodeRequest;
import com.javanix.portal.identity.CurrentUserProvider;
import com.javanix.skill.tree.edge.TreeService;
import com.javanix.skill.tree.item.CreateResult;
import com.javanix.skill.tree.item.ItemService;
import com.javanix.skill.tree.item.Status;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.RestController;

@RestController
class TreeController implements TreeApi {

    private final CurrentUserProvider currentUser;
    private final ItemService items;
    private final TreeService tree;
    private final TreeMapper mapper;

    TreeController(CurrentUserProvider currentUser, ItemService items, TreeService tree, TreeMapper mapper) {
        this.currentUser = currentUser;
        this.items = items;
        this.tree = tree;
        this.mapper = mapper;
    }

    @Override
    public ResponseEntity<Tree> getTree() {
        return ResponseEntity.ok(mapper.toTree(tree.tree(currentUser.current().id())));
    }

    @Override
    public ResponseEntity<TreeItem> createGroup(CreateGroupRequest request) {
        var color = request.getColor() == null ? null : request.getColor().getValue();
        return created(items.createGroup(currentUser.current().id(), request.getId(), request.getParentId(),
                request.getTitle(), color));
    }

    @Override
    public ResponseEntity<TreeItem> updateGroup(UUID id, UpdateGroupRequest request) {
        var color = request.getColor() == null ? null : request.getColor().getValue();
        var item = items.updateGroup(currentUser.current().id(), id, request.getTitle(), color, request.getVersion());
        return ResponseEntity.ok(mapper.toItem(item));
    }

    @Override
    public ResponseEntity<TreeItem> createNode(CreateNodeRequest request) {
        return created(tree.createNode(currentUser.current().id(), request.getId(), request.getParentId(),
                request.getTitle(), request.getDeadline(), request.getDetails(), request.getPredecessorIds()));
    }

    @Override
    public ResponseEntity<TreeItem> updateNode(UUID id, UpdateNodeRequest request) {
        var item = items.updateNode(currentUser.current().id(), id, request.getTitle(), request.getDeadline(),
                request.getDetails(), request.getStartedOn(), request.getCompletedOn(), request.getArchivedOn(),
                request.getVersion());
        return ResponseEntity.ok(mapper.toItem(item));
    }

    private ResponseEntity<TreeItem> created(CreateResult result) {
        return ResponseEntity.status(result.created() ? HttpStatus.CREATED : HttpStatus.OK)
                .body(mapper.toItem(result.item()));
    }

    @Override
    public ResponseEntity<TreeItem> transitionNode(UUID id, TransitionRequest request) {
        var to = Status.valueOf(request.getTo().name());
        return ResponseEntity.ok(mapper.toItem(
                tree.transition(currentUser.current().id(), id, to, request.getDate())));
    }

    @Override
    public ResponseEntity<Edge> createEdge(Edge edge) {
        var result = tree.createEdge(currentUser.current().id(), edge.getPredecessorId(), edge.getSuccessorId());
        return ResponseEntity.status(result.created() ? HttpStatus.CREATED : HttpStatus.OK)
                .body(mapper.toEdge(result.edge()));
    }

    @Override
    public ResponseEntity<Void> deleteEdge(UUID predecessorId, UUID successorId) {
        tree.deleteEdge(currentUser.current().id(), predecessorId, successorId);
        return ResponseEntity.noContent().build();
    }

    @Override
    public ResponseEntity<Void> deleteItems(DeleteItemsRequest request) {
        tree.delete(currentUser.current().id(), request.getIds(), Boolean.TRUE.equals(request.getRecursive()));
        return ResponseEntity.noContent().build();
    }
}
