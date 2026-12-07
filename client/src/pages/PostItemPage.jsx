import React from "react";
import { useNavigate } from "react-router-dom";
import { PostItemModal } from "../components/post/PostItemModal";

export function PostItemPage() {
  const navigate = useNavigate();

  return (
    <PostItemModal
      isOpen={true}
      onClose={() => navigate(-1)}
      onPostSuccess={(created) => {
        if (created?.id) {
          navigate(`/item/${created.id}`, { replace: true });
        } else {
          navigate("/", { replace: true });
        }
      }}
    />
  );
}
