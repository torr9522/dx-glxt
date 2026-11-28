from sqlalchemy import select
from sqlalchemy.orm import Session

from .models import Assignment, Connection, Endpoint, Host, Panel, Person, Route, RouteConnection, RoutePerson, RouteSplitOutput, RouteStep
from .route_order import next_route_sort_order


DEMO_PREFIX = "[DEMO] "


def load_demo_data(db: Session) -> dict[str, int]:
    if db.scalar(select(Host).where(Host.is_demo.is_(True)).limit(1)):
        return demo_counts(db)

    panel_a = Panel(name="[DEMO] 自有面板 A", software="ForwardX", ownership="owned", notes=DEMO_PREFIX + "演示面板", is_demo=True)
    panel_b = Panel(name="[DEMO] 自有面板 B", software="自建转发", ownership="owned", notes=DEMO_PREFIX + "演示面板", is_demo=True)
    panel_shared = Panel(name="[DEMO] 拼车面板甲", software="第三方面板", ownership="shared", notes=DEMO_PREFIX + "演示面板", is_demo=True)
    panel_split = Panel(name="[DEMO] 落地分流", software="手工记录", ownership="owned", notes=DEMO_PREFIX + "演示分流", is_demo=True)
    db.add_all([panel_a, panel_b, panel_shared, panel_split])
    db.flush()

    def host(name, role, region, address="", notes=""):
        item = Host(name=DEMO_PREFIX + name, role=role, region=region, address=address, notes=DEMO_PREFIX + notes, is_demo=True)
        db.add(item)
        db.flush()
        return item

    gz = host("示例入口 A", "entry", "示例区域 A", "demo-gz.example.invalid", "共享入口")
    qh = host("示例交换点 A", "ix", "示例区域 B", "demo-qh.example.invalid")
    qix = host("示例交换点 B", "ix", "示例区域 C", "demo-qix.example.invalid", "多线路复用 IX")
    blind = host("示例交换点 C", "ix", "示例区域 C", "demo-blind.example.invalid")
    hk = host("示例落地 A", "landing", "示例区域 C", "demo-hk.example.invalid")
    examplecloud = host("示例落地 B", "landing", "示例区域 D", "demo-examplecloud.example.invalid")
    japan = host("示例落地 C", "landing", "示例区域 E", "demo-jp.example.invalid")
    singapore = host("示例落地 D", "landing", "示例区域 F", "demo-sg.example.invalid")
    hk_home = host("示例出口 A出口", "exit", "示例区域 C", "demo-hk-home.example.invalid", "示例落地 A和 ExampleCloud 共用")
    us_home = host("示例出口 B出口", "exit", "示例区域 D", "demo-us-home.example.invalid")

    def endpoint(host_obj, port, purpose, panel, protocol="tcp_udp"):
        item = Endpoint(host_id=host_obj.id, port=port, protocol=protocol, purpose=DEMO_PREFIX + purpose, service_name="DEMO", panel_id=panel.id if panel else None, notes=DEMO_PREFIX + "演示端口", status="active", is_demo=True)
        db.add(item)
        db.flush()
        return item

    gz_qh = endpoint(gz, 18001, "示例交换点 A 入口", panel_a)
    gz_qix = endpoint(gz, 18002, "示例交换点 B 入口", panel_a)
    gz_blind = endpoint(gz, 18003, "示例交换点 C 入口", panel_b)
    gz_direct = endpoint(gz, 18080, "香港直达入口", panel_shared)
    gz_unrelated = endpoint(gz, 18999, "独立测试端口（无任何关系）", panel_b, "tcp")
    qh_in = endpoint(qh, 18101, "示例交换点 A 转发", panel_a)
    qix_in = endpoint(qix, 18102, "示例交换点 B 转发", panel_b)
    blind_in = endpoint(blind, 18103, "示例交换点 C 转发", panel_shared)
    hk_qh = endpoint(hk, 18080, "前海线路落地", panel_a)
    hk_direct = endpoint(hk, 443, "广州直达落地", panel_shared, "tcp")
    examplecloud_in = endpoint(examplecloud, 18201, "示例交换点 B 美西落地", panel_b)
    japan_in = endpoint(japan, 443, "示例落地 C", panel_shared, "tcp")
    sg_in = endpoint(singapore, 443, "示例落地 D", panel_b, "tcp")
    hk_exit = endpoint(hk_home, 443, "示例出口 A共享出口", panel_split, "tcp")
    us_exit = endpoint(us_home, 443, "示例出口 B出口", panel_split, "tcp")

    def connect(source, target, panel, description, status="verified"):
        item = Connection(upstream_endpoint_id=source.id, downstream_endpoint_id=target.id, panel_id=panel.id, forward_type="port_forward", description=DEMO_PREFIX + description, verification_status=status, is_demo=True)
        db.add(item)
        db.flush()
        return item

    e_gz_qh = connect(gz_qh, qh_in, panel_a, "广州到示例交换点 A")
    e_qh_hk = connect(qh_in, hk_qh, panel_a, "示例交换点 A 到示例落地 A")
    e_hk_home = connect(hk_qh, hk_exit, panel_split, "示例落地 A到示例出口 A")
    e_gz_qix = connect(gz_qix, qix_in, panel_a, "广州到 示例交换点 B")
    e_qix_examplecloud = connect(qix_in, examplecloud_in, panel_b, "示例交换点 B 到 示例落地 B")
    e_examplecloud_hk_home = connect(examplecloud_in, hk_exit, panel_split, "ExampleCloud 复用示例出口 A")
    e_examplecloud_us_home = connect(examplecloud_in, us_exit, panel_split, "ExampleCloud 到示例出口 B")
    e_gz_blind = connect(gz_blind, blind_in, panel_b, "广州到示例交换点 C")
    e_blind_jp = connect(blind_in, japan_in, panel_shared, "示例交换点 C 到日本")
    e_qix_sg = connect(qix_in, sg_in, panel_b, "示例交换点 B 到示例区域 F", "pending")
    e_gz_direct = connect(gz_direct, hk_direct, panel_shared, "示例直达线路")
    e_hk_direct_home = connect(hk_direct, hk_exit, panel_split, "直达落地到示例出口 A")

    def route(name, edges):
        item = Route(
            name=DEMO_PREFIX + name, notes=DEMO_PREFIX + "人工确认线路",
            sort_order=next_route_sort_order(db), is_demo=True,
        )
        db.add(item)
        db.flush()
        for index, edge in enumerate(edges):
            db.add(RouteConnection(route_id=item.id, connection_id=edge.id, position=index))
        nodes = [edges[0].upstream, *(edge.downstream for edge in edges)]
        base_nodes = [endpoint_obj for endpoint_obj in nodes if endpoint_obj.host.role != "exit"]
        for index, endpoint_obj in enumerate(base_nodes):
            db.add(RouteStep(
                route_id=item.id,
                position=index,
                role=endpoint_obj.host.role,
                label=endpoint_obj.host.name,
                host_id=endpoint_obj.host_id,
                endpoint_id=endpoint_obj.id,
                address=endpoint_obj.host.address,
                port=endpoint_obj.port,
                protocol=endpoint_obj.protocol,
                transport={"tcp": "TCP", "tcp_udp": "TCP+UDP"}.get(endpoint_obj.protocol, endpoint_obj.protocol),
                panel_id=endpoint_obj.panel_id,
                panel_name=endpoint_obj.panel.name if endpoint_obj.panel else "",
                aliases=endpoint_obj.host.aliases,
                notes=endpoint_obj.notes,
            ))
        for index, endpoint_obj in enumerate(endpoint_obj for endpoint_obj in nodes if endpoint_obj.host.role == "exit"):
            item.split_mode = "ai"
            db.add(RouteSplitOutput(
                route_id=item.id, position=index,
                landing_position=max((position for position, base in enumerate(base_nodes) if base.host.role == "landing"), default=None),
                label=endpoint_obj.host.name, host_id=endpoint_obj.host_id, endpoint_id=endpoint_obj.id,
                address=endpoint_obj.host.address, port=endpoint_obj.port, protocol=endpoint_obj.protocol,
                transport={"tcp": "TCP", "tcp_udp": "TCP+UDP"}.get(endpoint_obj.protocol, endpoint_obj.protocol),
                panel_id=endpoint_obj.panel_id, panel_name=endpoint_obj.panel.name if endpoint_obj.panel else "",
                aliases=endpoint_obj.host.aliases, notes=endpoint_obj.notes,
            ))
        return item

    route_qh = route("示例交换点 A → 示例出口 A", [e_gz_qh, e_qh_hk, e_hk_home])
    route_qix_hk = route("示例交换点 B → ExampleCloud → 示例出口 A", [e_gz_qix, e_qix_examplecloud, e_examplecloud_hk_home])
    route_qix_us = route("示例交换点 B → ExampleCloud → 示例出口 B", [e_gz_qix, e_qix_examplecloud, e_examplecloud_us_home])
    route_blind = route("示例交换点 C → 日本", [e_gz_blind, e_blind_jp])
    route_sg = route("示例交换点 B → 示例区域 F", [e_gz_qix, e_qix_sg])
    route_direct = route("示例直达线路 → 示例出口 A", [e_gz_direct, e_hk_direct_home])

    zhang = Person(name=DEMO_PREFIX + "示例用户甲", notes=DEMO_PREFIX + "使用多条线路", is_demo=True)
    li = Person(name=DEMO_PREFIX + "示例用户乙", notes=DEMO_PREFIX + "示例落地 A共用者", is_demo=True)
    wang = Person(name=DEMO_PREFIX + "示例用户丙", notes=DEMO_PREFIX + "示例落地 A共用者", is_demo=True)
    db.add_all([zhang, li, wang])
    db.flush()
    db.add_all([
        Assignment(person_id=zhang.id, endpoint_id=hk_qh.id, route_id=route_qh.id, notes=DEMO_PREFIX + "主线路", is_demo=True),
        Assignment(person_id=zhang.id, endpoint_id=examplecloud_in.id, route_id=route_qix_hk.id, notes=DEMO_PREFIX + "备用线路", is_demo=True),
        Assignment(person_id=li.id, endpoint_id=hk_qh.id, route_id=route_qh.id, notes=DEMO_PREFIX + "共用示例落地 A", is_demo=True),
        Assignment(person_id=wang.id, endpoint_id=hk_qh.id, route_id=route_qh.id, notes=DEMO_PREFIX + "共用示例落地 A", is_demo=True),
        Assignment(person_id=wang.id, endpoint_id=hk_direct.id, route_id=route_direct.id, notes=DEMO_PREFIX + "直达线路", is_demo=True),
    ])
    db.add_all([
        RoutePerson(route_id=route_qh.id, person_id=zhang.id, notes=DEMO_PREFIX + "主线路"),
        RoutePerson(route_id=route_qix_hk.id, person_id=zhang.id, notes=DEMO_PREFIX + "备用线路"),
        RoutePerson(route_id=route_qh.id, person_id=li.id, notes=DEMO_PREFIX + "共用示例落地 A"),
        RoutePerson(route_id=route_qh.id, person_id=wang.id, notes=DEMO_PREFIX + "共用示例落地 A"),
        RoutePerson(route_id=route_direct.id, person_id=wang.id, notes=DEMO_PREFIX + "直达线路"),
    ])
    db.commit()
    return demo_counts(db)


def demo_counts(db: Session) -> dict[str, int]:
    return {
        "panels": len(db.scalars(select(Panel).where(Panel.is_demo.is_(True))).all()),
        "hosts": len(db.scalars(select(Host).where(Host.is_demo.is_(True))).all()),
        "endpoints": len(db.scalars(select(Endpoint).where(Endpoint.is_demo.is_(True))).all()),
        "connections": len(db.scalars(select(Connection).where(Connection.is_demo.is_(True))).all()),
        "routes": len(db.scalars(select(Route).where(Route.is_demo.is_(True))).all()),
        "persons": len(db.scalars(select(Person).where(Person.is_demo.is_(True))).all()),
        "assignments": len(db.scalars(select(Assignment).where(Assignment.is_demo.is_(True))).all()),
    }
