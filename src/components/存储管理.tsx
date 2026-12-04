/**
 * 存储管理面板：看「用户数据」里快照占了多大、各方案各占多少，
 * 并能手动收紧到保留策略、清空某个方案的快照，以及删除某个浏览器的习惯文件。
 *
 * 方案配置体量很小，不在这里列。
 */
import { DatabaseOutlined, DeleteOutlined, ReloadOutlined } from "@ant-design/icons";
import { Button, Drawer, Empty, Flex, Popconfirm, Progress, Table, Typography } from "antd";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  type 快照占用,
  清空方案快照,
  执行全局清理,
  快照占用统计,
} from "~/快照磁盘";
import { 删习惯文件 } from "~/userSettings";

const 字节文本 = (字节: number): string => {
  if (字节 < 1024) return `${字节} B`;
  if (字节 < 1024 * 1024) return `${(字节 / 1024).toFixed(1)} KB`;
  if (字节 < 1024 * 1024 * 1024) return `${(字节 / 1024 / 1024).toFixed(1)} MB`;
  return `${(字节 / 1024 / 1024 / 1024).toFixed(2)} GB`;
};

export default function 存储管理() {
  const [开, set开] = useState(false);
  const [占用, set占用] = useState<快照占用 | null>(null);
  const [忙, set忙] = useState(false);

  const 刷新 = useCallback(async () => {
    set忙(true);
    try {
      set占用(await 快照占用统计());
    } finally {
      set忙(false);
    }
  }, []);

  useEffect(() => {
    if (开) void 刷新();
  }, [开, 刷新]);

  const 清理 = async () => {
    set忙(true);
    try {
      await 执行全局清理();
      await 刷新();
    } finally {
      set忙(false);
    }
  };

  const 清空 = async (目录: string) => {
    set忙(true);
    try {
      await 清空方案快照(目录);
      await 刷新();
    } finally {
      set忙(false);
    }
  };

  const 删习惯 = async (目录: string, 文件名: string) => {
    set忙(true);
    try {
      await 删习惯文件(目录, 文件名);
      await 刷新();
    } finally {
      set忙(false);
    }
  };

  // 把各方案的习惯文件摊平成一行一条，方便单独删除
  const 习惯行 = useMemo(
    () =>
      (占用?.方案 ?? []).flatMap((方案) =>
        方案.习惯文件.map((文件名) => ({ 目录: 方案.目录, 文件名 })),
      ),
    [占用],
  );

  const 百分比 = 占用 && 占用.预算 > 0
    ? Math.min(100, (占用.总字节 / 占用.预算) * 100)
    : 0;

  return (
    <>
      <Button icon={<DatabaseOutlined />} onClick={() => set开(true)}>
        存储管理
      </Button>
      <Drawer
        title="存储管理"
        onClose={() => set开(false)}
        closable
        destroyOnHidden
        placement="right"
        width={520}
        open={开}
        extra={<Button icon={<ReloadOutlined />} loading={忙} onClick={() => void 刷新()}>刷新</Button>}
      >
        <Flex vertical gap="middle">
          <div>
            <Flex justify="space-between" align="baseline">
              <Typography.Text>快照占用</Typography.Text>
              <Typography.Text>
                {占用 ? `${字节文本(占用.总字节)} / ${字节文本(占用.预算)}` : "—"}
              </Typography.Text>
            </Flex>
            <Progress percent={Math.round(百分比)} showInfo={false} status={百分比 > 90 ? "exception" : "active"} />
            <Typography.Text type="secondary">
              {占用?.磁盘剩余 == null
                ? "磁盘剩余：不可用"
                : `磁盘剩余：${字节文本(占用.磁盘剩余)}`}
            </Typography.Text>
          </div>

          <Button loading={忙} onClick={() => void 清理()}>
            清理旧快照（每方案留最近 30 份，总量收紧到 2GB 内）
          </Button>

          {占用 && 占用.方案.length === 0 ? (
            <Empty description="还没有落盘快照" />
          ) : (
            <Table
              size="small"
              rowKey="目录"
              pagination={false}
              loading={忙}
              dataSource={占用?.方案 ?? []}
              columns={[
                {
                  title: "方案",
                  dataIndex: "目录",
                  key: "目录",
                  ellipsis: true,
                },
                {
                  title: "快照",
                  key: "份数",
                  width: 90,
                  align: "right",
                  render: (_, r) => `${r.份数} 份`,
                },
                {
                  title: "占用",
                  key: "字节",
                  width: 100,
                  align: "right",
                  render: (_, r) => 字节文本(r.字节),
                },
                {
                  title: "操作",
                  key: "操作",
                  width: 72,
                  render: (_, r) => (
                    <Popconfirm
                      title="清空快照"
                      description={`删除「${r.目录}」的全部 ${r.份数} 份快照？下次计算会重算。`}
                      okText="清空"
                      cancelText="取消"
                      onConfirm={() => void 清空(r.目录)}
                    >
                      <Button
                        type="text"
                        size="small"
                        danger
                        icon={<DeleteOutlined />}
                        disabled={r.份数 === 0}
                      />
                    </Popconfirm>
                  ),
                },
              ]}
            />
          )}

          <div>
            <Typography.Text>用户习惯</Typography.Text>
            <Typography.Text type="secondary" style={{ display: "block" }}>
              删除当前浏览器的习惯后，各表恢复默认排序（编码默认按频率降序）。
            </Typography.Text>
            {习惯行.length === 0 ? (
              <Empty description="还没有习惯文件" />
            ) : (
              <Table
                size="small"
                rowKey={(r) => `${r.目录}/${r.文件名}`}
                pagination={false}
                loading={忙}
                dataSource={习惯行}
                columns={[
                  {
                    title: "方案",
                    dataIndex: "目录",
                    key: "目录",
                    ellipsis: true,
                  },
                  {
                    title: "习惯文件",
                    dataIndex: "文件名",
                    key: "文件名",
                    ellipsis: true,
                  },
                  {
                    title: "操作",
                    key: "操作",
                    width: 72,
                    render: (_, r) => (
                      <Popconfirm
                        title="删除习惯"
                        description={`删除「${r.目录}/${r.文件名}」？该浏览器在该方案的排序、点击等习惯会恢复默认。`}
                        okText="删除"
                        cancelText="取消"
                        okButtonProps={{ danger: true }}
                        onConfirm={() => void 删习惯(r.目录, r.文件名)}
                      >
                        <Button type="text" size="small" danger icon={<DeleteOutlined />} />
                      </Popconfirm>
                    ),
                  },
                ]}
              />
            )}
          </div>
        </Flex>
      </Drawer>
    </>
  );
}
