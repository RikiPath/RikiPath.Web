# Admin tạo lớp và mời Giáo viên

- Admin mở **Tạo lịch & lớp học** trong menu **Lớp học & ghi danh** (`/admin/cohorts/create`). Nhập cấp độ, số tuần, ngày học mỗi tuần, giờ bắt đầu/kết thúc, sức chứa và học phí mỗi học viên cho toàn lớp. FE tạo lịch theo giờ Việt Nam; API kiểm tra cấp độ, mẫu lịch, chính sách sĩ số và tìm Giáo viên đủ cấp độ, không trùng lịch. Không cần chọn gói học.
- Chọn Giáo viên và gửi lời mời. Lớp ở trạng thái `Draft` cho đến khi Giáo viên nhận. Mỗi lần gửi dùng một UUID `idempotencyKey`; gửi lại cùng thao tác dùng lại UUID đó.
- Admin xem **Lời mời Giáo viên** để biết trạng thái và lý do từ chối. Admin có thể hủy lời mời còn chờ. Khi lời mời mới nhất của lớp nháp bị từ chối hoặc hủy, Admin chọn Giáo viên khác và gửi lại với `expectedCohortRevision` mới nhất.
- Giáo viên vào **Lời mời dạy lớp**, xem từng buổi học, rồi **Đồng ý dạy** hoặc **Từ chối** kèm lý do. Chỉ chấp nhận lịch còn đúng phiên bản lúc mời. Sau khi đồng ý, backend mở lớp cho ghi danh.
- Người học tìm lớp theo cấp độ, chọn lớp còn chỗ và đăng ký. Đơn PayOS dùng đúng học phí do Admin nhập và lưu snapshot; không tính học phí từ số buổi hay gói học.
- Các màn hình đề xuất mở lớp cũ được giữ để xem lịch sử qua liên kết cũ, nhưng thao tác tạo/duyệt đề xuất không còn dùng. Backend trả `409 MENTOR_SELF_SCHEDULING_CLOSED` cho thao tác đó.

Giao diện sử dụng `src/features/cohorts/api/cohortApi.js`; các endpoint và migration được mô tả trong README của `RikiPath.Backend`.
