package com.jp.projects.posts.web;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jp.projects.posts.config.CurrentDomainArgumentResolver;
import com.jp.projects.posts.config.SecurityConfig;
import com.jp.projects.posts.config.WebMvcConfig;
import com.jp.projects.posts.dto.post.PostRevisionResponse;
import com.jp.projects.posts.dto.post.PostUpdateRequest;
import com.jp.projects.posts.exception.NotFoundException;
import com.jp.projects.posts.service.DomainRef;
import com.jp.projects.posts.service.DomainService;
import com.jp.projects.posts.service.PostService;
import com.jp.projects.posts.validation.PostDataSize;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

@WebMvcTest(PostController.class)
@Import({SecurityConfig.class, WebMvcConfig.class, CurrentDomainArgumentResolver.class})
class PostControllerTest {

    private static final DomainRef DOMAIN = new DomainRef(1L, "diary/cya");

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private PostService postService;

    @MockitoBean
    private DomainService domainService;

    @BeforeEach
    void resolveDomain() {
        when(domainService.requireByName("diary/cya")).thenReturn(DOMAIN);
    }

    @Test
    void update_imdbStyleBody_passesNullData() throws Exception {
        send(patch("/posts/5"), """
                {"userId":1,"bodyText":"edited"}
                """).andExpect(status().isOk());

        verify(postService).update(5L, new PostUpdateRequest(1L, "edited", null), DOMAIN);
    }

    @Test
    void update_dataAtTheCap_isAccepted() throws Exception {
        send(patch("/posts/5"), updateBody(dataOfJsonSize(PostDataSize.MAX_BYTES)))
                .andExpect(status().isOk());
    }

    @Test
    void update_dataOverTheCap_returns400() throws Exception {
        send(patch("/posts/5"), updateBody(dataOfJsonSize(PostDataSize.MAX_BYTES + 1)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors.data").value("must be at most 32 KB as JSON"));
        verifyNoInteractions(postService);
    }

    @Test
    void createTopLevel_dataOverTheCap_returns400() throws Exception {
        send(post("/resources/3/posts"), """
                {"userId":1,"bodyText":"x","data":%s}
                """.formatted(dataOfJsonSize(PostDataSize.MAX_BYTES + 1)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors.data").exists());
        verifyNoInteractions(postService);
    }

    @Test
    void createReply_dataOverTheCap_returns400() throws Exception {
        send(post("/posts/5/replies"), """
                {"userId":1,"bodyText":"x","data":%s}
                """.formatted(dataOfJsonSize(PostDataSize.MAX_BYTES + 1)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors.data").exists());
        verifyNoInteractions(postService);
    }

    @Test
    void createPost_dataOverTheCap_returns400() throws Exception {
        send(post("/posts"), """
                {"username":"me","resourceId":3,"bodyText":"x","data":%s}
                """.formatted(dataOfJsonSize(PostDataSize.MAX_BYTES + 1)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors.data").exists());
        verifyNoInteractions(postService);
    }

    @Test
    void listRevisions_returnsTheServiceList() throws Exception {
        PostRevisionResponse revision = new PostRevisionResponse(10L, 5L, 1, "first", Map.of("kind", "entry"),
                Instant.parse("2026-12-01T10:00:00Z"), Instant.parse("2026-12-02T10:00:00Z"));
        when(postService.listRevisions(5L, DOMAIN)).thenReturn(List.of(revision));

        mockMvc.perform(get("/posts/5/revisions").header("X-Domain", "diary/cya"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].revisionNumber").value(1))
                .andExpect(jsonPath("$[0].bodyText").value("first"))
                .andExpect(jsonPath("$[0].supersededAt").value("2026-12-02T10:00:00Z"));
    }

    @Test
    void listRevisions_unknownPost_returns404() throws Exception {
        when(postService.listRevisions(eq(99L), any())).thenThrow(NotFoundException.of("Post", 99L));

        mockMvc.perform(get("/posts/99/revisions").header("X-Domain", "diary/cya"))
                .andExpect(status().isNotFound());
    }

    private ResultActions send(MockHttpServletRequestBuilder request, String body) throws Exception {
        return mockMvc.perform(request.contentType(MediaType.APPLICATION_JSON).header("X-Domain", "diary/cya")
                .content(body));
    }

    private static String updateBody(String data) {
        return """
                {"userId":1,"bodyText":"edited","data":%s}
                """.formatted(data);
    }

    /** A JSON object of exactly {@code bytes} bytes when compactly serialized: {"t":"aaa…"}. */
    private static String dataOfJsonSize(int bytes) {
        return "{\"t\":\"" + "a".repeat(bytes - "{\"t\":\"\"}".length()) + "\"}";
    }
}
