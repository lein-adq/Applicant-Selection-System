from typing import Protocol


class DocumentStorage(Protocol):
    """Private object storage for applicant documents. S3 API today; GCS/S3/R2 later."""

    def ensure_bucket(self) -> None: ...

    def put(self, key: str, data: bytes, content_type: str) -> None: ...

    def get(self, key: str) -> bytes:
        """Raises KeyError when the key does not exist."""
        ...
